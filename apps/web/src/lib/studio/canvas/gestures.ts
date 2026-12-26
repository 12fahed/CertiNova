import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import type { DesignDocument, Element } from '@certinova/render'
import { selectedElements } from '@/lib/design/arrange.ts'
import { replaceElements, type DocumentMutator } from '@/lib/design/commands.ts'
import {
  boundsOf,
  boxCenter,
  hitTestAll,
  rectFromPoints,
  unionRects,
  type Point,
  type Rect,
} from '@/lib/design/geometry.ts'
import type { EditOptions } from '../history.ts'
import type { Selection } from '../selection.ts'
import type { ViewportController } from '../viewport-controller.ts'
import {
  HANDLE_DIRECTION,
  handleCursor,
  hitFrame,
  selectionFrame,
  type Frame,
  type FrameTarget,
  type Handle,
} from './frame.ts'
import { enterGroup, marqueeSelect, pick } from './picking.ts'
import {
  resizeEdges,
  SNAP_PX,
  snapRect,
  snapTargets,
  type Guide,
  type SnapTargets,
} from './snapping.ts'
import {
  applyFrame,
  resizeFrame,
  rotateElements,
  rotationFor,
  translateElements,
} from './transform.ts'

/** What the controller needs from the studio. */
export interface GestureHost {
  document(): DesignDocument | null
  readonly selection: Selection
  readonly viewport: ViewportController
  /** False: selection and navigation only. */
  editable(): boolean
  /** True: no selection either, every drag pans (phone preview). */
  viewOnly?(): boolean
  edit(mutator: DocumentMutator, options: EditOptions): boolean
  seal(): void
}

/** A pointer event, in CSS px relative to the canvas element. */
export interface PointerInput {
  readonly x: number
  readonly y: number
  readonly pointerId: number
  readonly pointerType: string
  readonly button: number
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly ctrlKey: boolean
  readonly metaKey: boolean
}

/** Shown next to the pointer while resizing or rotating. */
export type Readout =
  | { readonly kind: 'size'; readonly width: number; readonly height: number }
  | { readonly kind: 'angle'; readonly degrees: number }

export interface CanvasGestures {
  /** Marquee rectangle, page pt. */
  readonly marquee: ShallowRef<Rect | null>
  readonly guides: ShallowRef<readonly Guide[]>
  /** The frame while rotating a selection, so handles turn with it. */
  readonly liveFrame: ShallowRef<Frame | null>
  readonly readout: ShallowRef<Readout | null>
  readonly cursor: Ref<string>
  /** Element under the pointer, outlined on hover. */
  readonly hovered: Ref<string | null>
  readonly enteredGroup: Ref<string | null>
  /** True while an element gesture runs. */
  readonly busy: Ref<boolean>
  pointerDown(input: PointerInput): void
  pointerMove(input: PointerInput): void
  pointerUp(input: PointerInput): void
  pointerCancel(input: PointerInput): void
  doubleClick(input: PointerInput): void
  pointerLeave(): void
  setSpace(down: boolean): void
  /** Ends any gesture, e.g. when the window loses focus. */
  cancel(): void
}

/** Movement before a press becomes a drag, CSS px. */
const DRAG_PX = 3
const TOUCH_DRAG_PX = 6

type State =
  | { kind: 'idle' }
  | {
      kind: 'press'
      pointerId: number
      screen: Point
      start: Point
      deferred: readonly string[] | null
      touch: boolean
    }
  | {
      kind: 'move'
      pointerId: number
      start: Point
      elements: Element[]
      bounds: Rect
      targets: SnapTargets
      key: string
    }
  | {
      kind: 'resize'
      pointerId: number
      handle: Handle
      start: Point
      frame: Frame
      elements: Element[]
      targets: SnapTargets
      key: string
    }
  | {
      kind: 'rotate'
      pointerId: number
      start: Point
      frame: Frame
      centre: Point
      elements: Element[]
      key: string
    }
  | { kind: 'marquee'; pointerId: number; start: Point; base: readonly string[] }
  | { kind: 'pan'; pointerId: number; last: Point }
  | { kind: 'pinch'; last: { distance: number; mid: Point } }

function describe(elements: readonly Element[]): string {
  return elements.length === 1 ? elements[0]!.name || 'layer' : `${elements.length} layers`
}

export function createCanvasGestures(host: GestureHost): CanvasGestures {
  const marquee = shallowRef<Rect | null>(null)
  const guides = shallowRef<readonly Guide[]>([])
  const liveFrame = shallowRef<Frame | null>(null)
  const readout = shallowRef<Readout | null>(null)
  const cursor = ref('default')
  const hovered = ref<string | null>(null)
  const enteredGroup = ref<string | null>(null)
  const busy = ref(false)
  const touches = new Map<number, Point>()
  let state: State = { kind: 'idle' }
  let space = false
  let counter = 0

  const toPt = (input: PointerInput): Point => host.viewport.screenToPt(input)
  const zoom = (): number => host.viewport.state.value.zoom
  const snapping = (input: PointerInput): boolean => !(input.ctrlKey || input.metaKey)

  /** Selected elements a gesture may change: locked ones stay put. */
  function movable(doc: DesignDocument): Element[] {
    return selectedElements(doc, host.selection.ids.value).filter((e) => !e.locked)
  }

  function currentFrame(doc: DesignDocument): Frame | null {
    const elements = selectedElements(doc, host.selection.ids.value)
    if (elements.length === 0 || elements.some((e) => e.locked)) return null
    return selectionFrame(elements)
  }

  function end(): void {
    if (state.kind === 'move' || state.kind === 'resize' || state.kind === 'rotate') host.seal()
    state = { kind: 'idle' }
    marquee.value = null
    guides.value = []
    liveFrame.value = null
    readout.value = null
    busy.value = false
  }

  function frameTarget(doc: DesignDocument, input: PointerInput): FrameTarget | null {
    if (!host.editable()) return null
    const frame = liveFrame.value ?? currentFrame(doc)
    if (!frame) return null
    return hitFrame(frame, input, host.viewport.ptToScreen, {
      radius: input.pointerType === 'touch' ? 14 : 7,
      rotate: true,
    })
  }

  function startPinch(): void {
    const [a, b] = [...touches.values()]
    if (!a || !b) return
    if (state.kind !== 'idle' && state.kind !== 'pinch') end()
    state = { kind: 'pinch', last: pinchOf(a, b) }
  }

  function pinchOf(a: Point, b: Point) {
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  function startElementGesture(
    doc: DesignDocument,
    input: PointerInput,
    target: FrameTarget,
  ): void {
    const frame = currentFrame(doc)!
    const elements = movable(doc)
    const key = `gesture:${++counter}`
    const start = toPt(input)
    busy.value = true
    if (target === 'rotate') {
      state = {
        kind: 'rotate',
        pointerId: input.pointerId,
        start,
        frame,
        centre: boxCenter(frame),
        elements,
        key,
      }
      liveFrame.value = frame
    } else {
      const targets = snapTargets(
        doc,
        elements.map((e) => e.id),
      )
      state = {
        kind: 'resize',
        pointerId: input.pointerId,
        handle: target,
        start,
        frame,
        elements,
        targets,
        key,
      }
    }
  }

  function startMove(doc: DesignDocument, pointerId: number, start: Point): boolean {
    const elements = movable(doc)
    if (elements.length === 0) return false
    const bounds = unionRects(elements.map(boundsOf))!
    const targets = snapTargets(
      doc,
      elements.map((e) => e.id),
    )
    state = {
      kind: 'move',
      pointerId,
      start,
      elements,
      bounds,
      targets,
      key: `gesture:${++counter}`,
    }
    busy.value = true
    return true
  }

  function edit(elements: Element[], label: string, key: string): void {
    host.edit(replaceElements(elements), { label, coalesceKey: key, gesture: true })
  }

  function onMove(input: PointerInput): void {
    if (state.kind !== 'move') return
    const at = toPt(input)
    let dx = at.x - state.start.x
    let dy = at.y - state.start.y
    if (input.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0
      else dx = 0
    }
    let found: readonly Guide[] = []
    if (snapping(input)) {
      const b = state.bounds
      const snap = snapRect({ ...b, x: b.x + dx, y: b.y + dy }, state.targets, SNAP_PX / zoom())
      dx += input.shiftKey && dx === 0 ? 0 : snap.dx
      dy += input.shiftKey && dy === 0 ? 0 : snap.dy
      found = snap.guides
    }
    guides.value = found
    edit(translateElements(state.elements, dx, dy), `move ${describe(state.elements)}`, state.key)
  }

  function onResize(input: PointerInput): void {
    if (state.kind !== 'resize') return
    const at = toPt(input)
    const options = {
      keepAspect:
        input.shiftKey || (state.elements.length === 1 && state.elements[0]!.type === 'qr'),
      fromCenter: input.altKey,
    }
    let delta = { x: at.x - state.start.x, y: at.y - state.start.y }
    let next = resizeFrame(state.frame, state.handle, delta, options)
    let found: readonly Guide[] = []
    if (snapping(input) && state.frame.rotation === 0) {
      const snap = snapRect(
        next,
        state.targets,
        SNAP_PX / zoom(),
        resizeEdges(HANDLE_DIRECTION[state.handle]),
      )
      if (snap.dx !== 0 || snap.dy !== 0) {
        delta = { x: delta.x + snap.dx, y: delta.y + snap.dy }
        next = resizeFrame(state.frame, state.handle, delta, options)
      }
      found = snapRect(
        next,
        state.targets,
        1e-6,
        resizeEdges(HANDLE_DIRECTION[state.handle]),
      ).guides
    }
    guides.value = found
    readout.value = { kind: 'size', width: next.width, height: next.height }
    edit(
      applyFrame(state.elements, state.frame, next),
      `resize ${describe(state.elements)}`,
      state.key,
    )
  }

  function onRotate(input: PointerInput): void {
    if (state.kind !== 'rotate') return
    const angle = rotationFor(
      state.centre,
      state.start,
      toPt(input),
      state.frame.rotation,
      input.shiftKey,
    )
    const delta = angle - state.frame.rotation
    liveFrame.value = { ...state.frame, rotation: angle }
    readout.value = { kind: 'angle', degrees: angle }
    edit(
      rotateElements(state.elements, state.centre, delta),
      `rotate ${describe(state.elements)}`,
      state.key,
    )
  }

  function updateHover(input: PointerInput): void {
    const doc = host.document()
    if (!doc || host.viewOnly?.()) return
    if (space) {
      cursor.value = 'grab'
      hovered.value = null
      return
    }
    const target = frameTarget(doc, input)
    if (target) {
      const frame = liveFrame.value ?? currentFrame(doc)!
      cursor.value = handleCursor(target, frame.rotation)
      hovered.value = null
      return
    }
    const id = hitTestAll(doc, toPt(input))[0] ?? null
    hovered.value = id
    cursor.value = id && host.editable() ? 'move' : 'default'
  }

  return {
    marquee,
    guides,
    liveFrame,
    readout,
    cursor,
    hovered,
    enteredGroup,
    busy,

    pointerDown(input) {
      if (input.pointerType === 'touch') {
        touches.set(input.pointerId, { x: input.x, y: input.y })
        if (touches.size === 2) return startPinch()
        if (touches.size > 2) return
      }
      if (state.kind !== 'idle') return
      if (input.button === 1 || (input.button === 0 && (space || host.viewOnly?.()))) {
        state = { kind: 'pan', pointerId: input.pointerId, last: input }
        cursor.value = 'grabbing'
        return
      }
      if (input.button !== 0) return
      const doc = host.document()
      if (!doc) return
      const target = frameTarget(doc, input)
      if (target) return startElementGesture(doc, input, target)

      const touch = input.pointerType === 'touch'
      const selected = host.selection.ids.value
      if (selected.length === 0) enteredGroup.value = null
      const result = pick(doc, selected, {
        point: toPt(input),
        additive: input.shiftKey,
        cycle: input.altKey,
        enteredGroup: enteredGroup.value,
      })
      enteredGroup.value = result.enteredGroup
      if (!result.target) {
        if (touch) {
          state = { kind: 'pan', pointerId: input.pointerId, last: input }
          return
        }
        if (!input.shiftKey) host.selection.clear()
        state = {
          kind: 'marquee',
          pointerId: input.pointerId,
          start: toPt(input),
          base: input.shiftKey ? selected : [],
        }
        return
      }
      const plain = !input.shiftKey && !input.altKey
      const keep = plain && result.ids.every((id) => selected.includes(id))
      if (!keep) host.selection.set(result.ids)
      state = {
        kind: 'press',
        pointerId: input.pointerId,
        screen: { x: input.x, y: input.y },
        start: toPt(input),
        deferred: keep ? result.ids : null,
        touch,
      }
    },

    pointerMove(input) {
      if (input.pointerType === 'touch' && touches.has(input.pointerId)) {
        touches.set(input.pointerId, { x: input.x, y: input.y })
      }
      switch (state.kind) {
        case 'idle':
          return updateHover(input)
        case 'pinch': {
          const [a, b] = [...touches.values()]
          if (!a || !b) return
          const next = pinchOf(a, b)
          if (state.last.distance > 0) {
            host.viewport.zoomTo(zoom() * (next.distance / state.last.distance), next.mid)
          }
          host.viewport.panBy(next.mid.x - state.last.mid.x, next.mid.y - state.last.mid.y)
          state.last = next
          return
        }
        case 'pan':
          if (input.pointerId !== state.pointerId) return
          host.viewport.panBy(input.x - state.last.x, input.y - state.last.y)
          state.last = { x: input.x, y: input.y }
          return
        case 'press': {
          if (input.pointerId !== state.pointerId) return
          const distance = Math.hypot(input.x - state.screen.x, input.y - state.screen.y)
          if (distance < (state.touch ? TOUCH_DRAG_PX : DRAG_PX)) return
          const doc = host.document()
          if (!doc || !host.editable() || !startMove(doc, state.pointerId, state.start)) {
            state = { kind: 'idle' }
            return
          }
          return onMove(input)
        }
        case 'move':
          return onMove(input)
        case 'resize':
          return onResize(input)
        case 'rotate':
          return onRotate(input)
        case 'marquee': {
          const doc = host.document()
          if (!doc) return
          const rect = rectFromPoints(state.start, toPt(input))
          marquee.value = rect
          host.selection.set(marqueeSelect(doc, rect, state.base))
          return
        }
      }
    },

    pointerUp(input) {
      touches.delete(input.pointerId)
      if (state.kind === 'pinch') {
        if (touches.size < 2) state = { kind: 'idle' }
        return
      }
      if ('pointerId' in state && state.pointerId !== input.pointerId) return
      if (state.kind === 'press' && state.deferred) host.selection.set(state.deferred)
      end()
      updateHover(input)
    },

    pointerCancel(input) {
      touches.delete(input.pointerId)
      end()
    },

    doubleClick(input) {
      const doc = host.document()
      if (!doc) return
      const result = enterGroup(doc, toPt(input))
      if (!result) return
      enteredGroup.value = result.enteredGroup
      host.selection.set(result.ids)
    },

    pointerLeave() {
      hovered.value = null
    },

    setSpace(down) {
      space = down
      if (state.kind === 'idle') cursor.value = down ? 'grab' : 'default'
    },

    cancel() {
      touches.clear()
      end()
    },
  }
}
