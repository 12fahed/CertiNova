import { describe, expect, it } from 'vitest'
import { boundsOf, containsPoint, hitTestAll, normalizeAngle } from '@/lib/design/geometry.ts'
import { design, openSession, qr, text } from '@/test/docs.ts'
import { createSelection } from '../selection.ts'
import { createViewportController } from '../viewport-controller.ts'
import { handleCursor, handlePoints, hitFrame, selectionFrame, type Frame } from './frame.ts'
import { createCanvasGestures, type PointerInput } from './gestures.ts'
import { enterGroup, marqueeSelect, pick, selectAllIds } from './picking.ts'
import { resizeEdges, snapRect, snapTargets } from './snapping.ts'
import {
  applyFrame,
  resizeFrame,
  rotateElements,
  rotationFor,
  translateElements,
} from './transform.ts'

const close = (a: number, b: number, digits = 2) => expect(a).toBeCloseTo(b, digits)

describe('hit testing with rotation', () => {
  const box = { x: 100, y: 100, width: 200, height: 20, rotation: 90 }

  it('tests points in the rotated box, not its unrotated one', () => {
    // Turned a quarter, the 200 × 20 box stands upright around its centre (200, 110).
    expect(containsPoint(box, { x: 200, y: 30 })).toBe(true)
    expect(containsPoint(box, { x: 120, y: 110 })).toBe(false)
  })

  it('lists visible unlocked layers under a point, top first', () => {
    const doc = design([
      text('a', { x: 0, y: 0, width: 200, height: 200 }),
      text('b', { x: 50, y: 50, width: 100, height: 100 }),
      text('c', { x: 50, y: 50, width: 100, height: 100, hidden: true }),
      text('d', { x: 50, y: 50, width: 100, height: 100, locked: true }),
    ])
    expect(hitTestAll(doc, { x: 60, y: 60 })).toEqual(['b', 'a'])
    expect(hitTestAll(doc, { x: 60, y: 60 }, { includeLocked: true })).toEqual(['d', 'b', 'a'])
  })

  it('gives the bounds of a rotated box', () => {
    const b = boundsOf({ x: 0, y: 0, width: 100, height: 100, rotation: 45 })
    close(b.width, 141.42)
    close(b.x, 50 - 70.71)
  })

  it('normalises angles to (-180, 180]', () => {
    expect(normalizeAngle(190)).toBe(-170)
    expect(normalizeAngle(-180)).toBe(180)
    expect(normalizeAngle(360)).toBe(0)
  })
})

describe('picking', () => {
  const doc = design([
    text('back', { x: 0, y: 0, width: 300, height: 200 }),
    text('g1', { x: 10, y: 10, width: 50, height: 50, group: 'g' }),
    text('g2', { x: 100, y: 10, width: 50, height: 50, group: 'g' }),
    text('front', { x: 0, y: 0, width: 60, height: 60 }),
  ])
  const at = (x: number, y: number, extra: Partial<Parameters<typeof pick>[2]> = {}) => ({
    point: { x, y },
    additive: false,
    cycle: false,
    enteredGroup: null,
    ...extra,
  })

  it('selects the top element, and its whole group', () => {
    expect(pick(doc, [], at(5, 5)).ids).toEqual(['front'])
    expect(pick(doc, [], at(110, 20)).ids).toEqual(['g1', 'g2'])
  })

  it('cycles down the stack with Alt', () => {
    let selected = pick(doc, [], at(20, 20)).ids
    expect(selected).toEqual(['front'])
    selected = pick(doc, selected, at(20, 20, { cycle: true })).ids
    expect(selected).toEqual(['g1', 'g2'])
    selected = pick(doc, ['g1'], at(20, 20, { cycle: true })).ids
    expect(selected).toEqual(['back'])
    expect(pick(doc, ['back'], at(20, 20, { cycle: true })).ids).toEqual(['front'])
  })

  it('toggles with Shift', () => {
    expect(pick(doc, ['front'], at(110, 20, { additive: true })).ids).toEqual(['front', 'g1', 'g2'])
    expect(pick(doc, ['front', 'g1', 'g2'], at(110, 20, { additive: true })).ids).toEqual(['front'])
    expect(pick(doc, ['front'], at(390, 290, { additive: true })).ids).toEqual(['front'])
  })

  it('enters a group on double-click and then picks single members', () => {
    const entered = enterGroup(doc, { x: 110, y: 20 })!
    expect(entered).toMatchObject({ ids: ['g2'], enteredGroup: 'g' })
    expect(pick(doc, entered.ids, at(110, 20, { enteredGroup: 'g' })).ids).toEqual(['g2'])
    expect(pick(doc, entered.ids, at(250, 150, { enteredGroup: 'g' })).enteredGroup).toBeNull()
    expect(enterGroup(doc, { x: 5, y: 5 })).toBeNull()
  })

  it('selects by marquee: touching bounds, groups whole, locked and hidden left out', () => {
    const marquee = design([
      text('a', { x: 0, y: 0, width: 40, height: 40 }),
      text('b', { x: 100, y: 0, width: 40, height: 40, group: 'g' }),
      text('c', { x: 300, y: 200, width: 40, height: 40, group: 'g' }),
      text('d', { x: 0, y: 100, width: 40, height: 40, locked: true }),
      text('e', { x: 50, y: 50, width: 10, height: 10, hidden: true }),
    ])
    expect(marqueeSelect(marquee, { x: 30, y: 30, width: 80, height: 80 })).toEqual(['a', 'b', 'c'])
    expect(marqueeSelect(marquee, { x: 0, y: 90, width: 50, height: 50 }, ['a'])).toEqual(['a'])
    expect(selectAllIds(marquee)).toEqual(['a', 'b', 'c'])
  })
})

describe('snapping', () => {
  const doc = design([text('other', { x: 200, y: 100, width: 100, height: 50 }), text('me')])
  const targets = snapTargets(doc, ['me'])

  it('collects page edges and centres and other layers, not the moving ones', () => {
    expect(targets.x.map((l) => l.at)).toEqual([0, 200, 400, 200, 250, 300])
    expect(targets.y.map((l) => l.at)).toEqual([0, 150, 300, 100, 125, 150])
  })

  it('snaps the nearest line within the threshold and returns its guide', () => {
    const result = snapRect({ x: 103, y: 10, width: 100, height: 20 }, targets, 6)
    expect(result.dx).toBe(-3)
    expect(result.dy).toBe(0)
    expect(result.guides).toContainEqual({ axis: 'x', at: 200, from: 0, to: 300 })
  })

  it('does not snap beyond the threshold', () => {
    const result = snapRect({ x: 108, y: 30, width: 100, height: 20 }, targets, 6)
    expect(result).toEqual({ dx: 0, dy: 0, guides: [] })
  })

  it('snaps to other layers with a guide spanning both', () => {
    const result = snapRect({ x: 10, y: 98, width: 50, height: 20 }, targets, 4)
    expect(result.dy).toBe(2)
    expect(result.guides).toContainEqual({ axis: 'y', at: 100, from: 10, to: 300 })
  })

  it('only snaps the dragged edge when resizing', () => {
    const edges = resizeEdges({ x: 1, y: 0 })
    expect(edges).toEqual({ x: ['end'], y: [] })
    const result = snapRect({ x: 0, y: 0, width: 197, height: 20 }, targets, 5, edges)
    expect(result.dx).toBe(3)
    expect(snapRect({ x: 3, y: 0, width: 50, height: 20 }, targets, 5, edges).dx).toBe(0)
  })
})

describe('resize maths', () => {
  const frame: Frame = { x: 100, y: 100, width: 200, height: 100, rotation: 0 }
  const free = { keepAspect: false, fromCenter: false }

  it('moves only the dragged edges', () => {
    expect(resizeFrame(frame, 'se', { x: 20, y: 10 }, free)).toMatchObject({
      x: 100,
      y: 100,
      width: 220,
      height: 110,
    })
    expect(resizeFrame(frame, 'w', { x: 20, y: 99 }, free)).toMatchObject({
      x: 120,
      y: 100,
      width: 180,
      height: 100,
    })
    expect(resizeFrame(frame, 'n', { x: 50, y: -30 }, free)).toMatchObject({
      x: 100,
      y: 70,
      width: 200,
      height: 130,
    })
  })

  it('keeps the aspect ratio with Shift, from the larger change', () => {
    const next = resizeFrame(frame, 'se', { x: 100, y: 0 }, { keepAspect: true, fromCenter: false })
    expect(next).toMatchObject({ x: 100, y: 100, width: 300, height: 150 })
    const edge = resizeFrame(frame, 'e', { x: 100, y: 0 }, { keepAspect: true, fromCenter: false })
    expect(edge).toMatchObject({ x: 100, width: 300, height: 150, y: 75 })
  })

  it('resizes around the centre with Alt', () => {
    expect(
      resizeFrame(frame, 'e', { x: 10, y: 0 }, { keepAspect: false, fromCenter: true }),
    ).toMatchObject({
      x: 90,
      width: 220,
    })
  })

  it('never flips or collapses', () => {
    const next = resizeFrame(frame, 'e', { x: -500, y: 0 }, free)
    expect(next.width).toBe(1)
    expect(next.x).toBe(100)
  })

  it('keeps the opposite corner fixed on a rotated frame', () => {
    const rotated: Frame = { ...frame, rotation: 30 }
    const anchor = handlePoints(rotated).nw
    const next = resizeFrame(rotated, 'se', { x: 30, y: 40 }, free)
    const after = handlePoints(next).nw
    close(after.x, anchor.x)
    close(after.y, anchor.y)
    expect(next.rotation).toBe(30)
    expect(next.width).toBeGreaterThan(frame.width)
  })

  it('scales a multi-selection with the frame', () => {
    const a = text('a', { x: 0, y: 0, width: 100, height: 50 })
    const b = text('b', { x: 100, y: 50, width: 100, height: 50 })
    const from = selectionFrame([a, b])!
    const [na, nb] = applyFrame([a, b], from, { ...from, width: 400, height: 200 })
    expect(na).toMatchObject({ x: 0, y: 0, width: 200, height: 100 })
    expect(nb).toMatchObject({ x: 200, y: 100, width: 200, height: 100 })
  })

  it('keeps QR codes square', () => {
    const code = qr('q', { x: 0, y: 0, width: 60, height: 60 })
    const [single] = applyFrame([code], code, { ...code, width: 90, height: 60 })
    expect(single!.width).toBe(single!.height)
    const other = text('t', { x: 100, y: 0, width: 60, height: 60 })
    const from = selectionFrame([code, other])!
    const [scaled] = applyFrame([code, other], from, { ...from, width: from.width * 2 })
    expect(scaled!.width).toBe(scaled!.height)
  })
})

describe('rotation', () => {
  const centre = { x: 0, y: 0 }

  it('follows the pointer around the centre', () => {
    close(rotationFor(centre, { x: 0, y: -10 }, { x: 10, y: 0 }, 0, false), 90)
  })

  it('snaps to 15° with Shift', () => {
    const angle = rotationFor(centre, { x: 10, y: 0 }, { x: 10, y: 3.2 }, 0, true)
    expect(angle).toBe(15)
    expect(rotationFor(centre, { x: 10, y: 0 }, { x: 10, y: 1 }, 0, true)).toBe(0)
  })

  it('turns a multi-selection around its centre', () => {
    const a = text('a', { x: 0, y: 0, width: 20, height: 20 })
    const [turned] = rotateElements([a], { x: 50, y: 10 }, 180)
    expect(turned).toMatchObject({ x: 80, y: 0, rotation: 180 })
    expect(translateElements([a], 5, -5)[0]).toMatchObject({ x: 5, y: -5 })
  })
})

describe('handles', () => {
  const frame: Frame = { x: 0, y: 0, width: 100, height: 50, rotation: 0 }
  const identity = (p: { x: number; y: number }) => p

  it('finds handles and the rotation handle', () => {
    const options = { radius: 6, rotate: true }
    expect(hitFrame(frame, { x: 101, y: 51 }, identity, options)).toBe('se')
    expect(hitFrame(frame, { x: 50, y: -24 }, identity, options)).toBe('rotate')
    expect(hitFrame(frame, { x: 50, y: 25 }, identity, options)).toBeNull()
  })

  it('hides edge handles on tiny frames', () => {
    const tiny = { ...frame, width: 10, height: 10 }
    expect(hitFrame(tiny, { x: 5, y: 0 }, identity, { radius: 3, rotate: false })).toBeNull()
  })

  it('turns resize cursors with the frame', () => {
    expect(handleCursor('e', 0)).toBe('ew-resize')
    expect(handleCursor('e', 90)).toBe('ns-resize')
    expect(handleCursor('se', 0)).toBe('nwse-resize')
    expect(handleCursor('rotate', 0)).toBe('grab')
  })
})

describe('canvas gestures', () => {
  async function setup() {
    const doc = design([
      text('a', { x: 50, y: 50, width: 100, height: 40 }),
      text('b', { x: 250, y: 200, width: 100, height: 40 }),
    ])
    const { session } = await openSession(doc)
    const selection = createSelection()
    const viewport = createViewportController(() => session.document.value?.page ?? null)
    viewport.setSize({ width: 400, height: 300 })
    viewport.zoomTo(1, { x: 0, y: 0 })
    viewport.panBy(-viewport.state.value.panX, -viewport.state.value.panY)
    const gestures = createCanvasGestures({
      document: () => session.document.value,
      selection,
      viewport,
      editable: () => true,
      edit: (mutator, options) => session.apply(mutator, options).ok,
      seal: () => session.seal(),
    })
    return { session, selection, gestures, viewport }
  }
  const input = (x: number, y: number, extra: Partial<PointerInput> = {}): PointerInput => ({
    x,
    y,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...extra,
  })
  const el = (s: Awaited<ReturnType<typeof setup>>['session'], id: string) =>
    s.document.value!.elements.find((e) => e.id === id)!

  it('drags an element as one undo step', async () => {
    const { session, gestures, selection } = await setup()
    gestures.pointerDown(input(60, 60))
    expect(selection.ids.value).toEqual(['a'])
    for (let i = 1; i <= 10; i++)
      gestures.pointerMove(input(60 + i * 7, 60 + i * 3, { ctrlKey: true }))
    gestures.pointerUp(input(130, 90))
    expect(el(session, 'a')).toMatchObject({ x: 120, y: 80 })
    expect(session.undoLabel.value).toBe('move a')
    session.undo()
    expect(el(session, 'a')).toMatchObject({ x: 50, y: 50 })
    expect(session.canUndo.value).toBe(false)
  })

  it('snaps while dragging and shows guides, not with Ctrl', async () => {
    const { session, gestures } = await setup()
    gestures.pointerDown(input(60, 60))
    gestures.pointerMove(input(60 + 147, 60))
    // Left edge at 197 snaps to the page centre line at 200.
    expect(el(session, 'a').x).toBe(200)
    expect(gestures.guides.value.length).toBeGreaterThan(0)
    gestures.pointerMove(input(60 + 147, 60, { ctrlKey: true }))
    expect(el(session, 'a').x).toBe(197)
    expect(gestures.guides.value).toEqual([])
    gestures.pointerUp(input(207, 60))
  })

  it('resizes from a handle and rotates from the rotation handle', async () => {
    const { session, gestures, selection } = await setup()
    selection.set(['a'])
    gestures.pointerDown(input(150, 90))
    gestures.pointerMove(input(170, 100, { ctrlKey: true }))
    gestures.pointerUp(input(170, 100))
    expect(el(session, 'a')).toMatchObject({ x: 50, y: 50, width: 120, height: 50 })
    gestures.pointerDown(input(110, 50 - 24))
    gestures.pointerMove(input(300, 75, { shiftKey: true }))
    gestures.pointerUp(input(300, 75))
    expect(el(session, 'a').rotation).toBe(90)
    expect(session.undoLabel.value).toBe('rotate a')
  })

  it('selects with a marquee and clears on an empty click', async () => {
    const { gestures, selection } = await setup()
    gestures.pointerDown(input(10, 10))
    gestures.pointerMove(input(390, 290))
    expect(gestures.marquee.value).not.toBeNull()
    expect(selection.ids.value).toEqual(['a', 'b'])
    gestures.pointerUp(input(390, 290))
    expect(gestures.marquee.value).toBeNull()
    gestures.pointerDown(input(200, 10))
    gestures.pointerUp(input(200, 10))
    expect(selection.ids.value).toEqual([])
  })

  it('keeps a multi-selection when pressing one of its members, until a plain click', async () => {
    const { gestures, selection } = await setup()
    selection.set(['a', 'b'])
    gestures.pointerDown(input(60, 60))
    expect(selection.ids.value).toEqual(['a', 'b'])
    gestures.pointerUp(input(60, 60))
    expect(selection.ids.value).toEqual(['a'])
  })

  it('pans with Space and the middle button, and pinch zooms on touch', async () => {
    const { gestures, viewport, session } = await setup()
    gestures.setSpace(true)
    gestures.pointerDown(input(60, 60))
    gestures.pointerMove(input(80, 70))
    gestures.pointerUp(input(80, 70))
    gestures.setSpace(false)
    expect(viewport.state.value).toMatchObject({ panX: 20, panY: 10 })
    expect(el(session, 'a').x).toBe(50)
    gestures.pointerDown(input(0, 0, { button: 1 }))
    gestures.pointerMove(input(-20, 0, { button: 1 }))
    gestures.pointerUp(input(-20, 0, { button: 1 }))
    expect(viewport.state.value.panX).toBe(0)

    const touch = (id: number, x: number, y: number) =>
      input(x, y, { pointerId: id, pointerType: 'touch' })
    gestures.pointerDown(touch(1, 100, 100))
    gestures.pointerDown(touch(2, 200, 100))
    gestures.pointerMove(touch(2, 300, 100))
    expect(viewport.state.value.zoom).toBeCloseTo(2)
    gestures.pointerUp(touch(1, 100, 100))
    gestures.pointerUp(touch(2, 300, 100))
  })

  it('moves a touched element on tablets', async () => {
    const { gestures, session } = await setup()
    const touch = (x: number, y: number) => input(x, y, { pointerType: 'touch' })
    gestures.pointerDown(touch(60, 60))
    gestures.pointerMove(touch(90, 60))
    gestures.pointerUp(touch(90, 60))
    expect(el(session, 'a').x).toBeGreaterThan(50)
  })
})
