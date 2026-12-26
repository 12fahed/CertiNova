import { onScopeDispose, type Ref } from 'vue'
import {
  createCanvasGestures,
  type CanvasGestures,
  type PointerInput,
} from '@/lib/studio/canvas/gestures.ts'
import { isTextEntry } from '@/lib/studio/shortcuts.ts'
import type { StudioContext } from './useStudio.ts'

export interface CanvasHandlers {
  onPointerDown(event: PointerEvent): void
  onPointerMove(event: PointerEvent): void
  onPointerUp(event: PointerEvent): void
  onPointerCancel(event: PointerEvent): void
  onPointerLeave(): void
  onDoubleClick(event: MouseEvent): void
  onWheel(event: WheelEvent): void
}

/**
 * Connects DOM pointer, wheel and Space key events on the canvas element to the gesture
 * controller. Pointer capture keeps a drag going outside the canvas.
 */
export function useCanvasGestures(
  studio: StudioContext,
  container: Ref<HTMLElement | null>,
  interactive: () => boolean,
): { gestures: CanvasGestures; handlers: CanvasHandlers } {
  const gestures = createCanvasGestures({
    document: () => studio.session.document.value,
    selection: studio.selection,
    viewport: studio.viewport,
    editable: () => interactive() && studio.editable.value,
    viewOnly: () => !interactive(),
    edit: (mutator, options) => studio.edit(mutator, options),
    seal: () => studio.session.seal(),
  })

  function local(event: MouseEvent): { x: number; y: number } {
    const rect = container.value!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function input(event: PointerEvent | MouseEvent): PointerInput {
    const pointer = event as PointerEvent
    return {
      ...local(event),
      pointerId: pointer.pointerId ?? 1,
      pointerType: pointer.pointerType ?? 'mouse',
      button: event.button,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
    }
  }

  // Throws when the pointer is no longer active (e.g. lifted already); the gesture still runs.
  function capture(element: HTMLElement, pointerId: number): void {
    try {
      element.setPointerCapture?.(pointerId)
    } catch {
      // Without capture, a drag ends when it leaves the canvas.
    }
  }

  const handlers: CanvasHandlers = {
    onPointerDown(event) {
      if (!container.value) return
      if (event.button === 1) event.preventDefault()
      if (event.button === 0 || event.button === 1) {
        container.value.focus({ preventScroll: true })
        capture(container.value, event.pointerId)
      }
      gestures.pointerDown(input(event))
    },
    onPointerMove: (event) => container.value && gestures.pointerMove(input(event)),
    onPointerUp(event) {
      if (!container.value) return
      if (container.value.hasPointerCapture?.(event.pointerId)) {
        container.value.releasePointerCapture(event.pointerId)
      }
      gestures.pointerUp(input(event))
    },
    onPointerCancel: (event) => gestures.pointerCancel(input(event)),
    onPointerLeave: () => gestures.pointerLeave(),
    onDoubleClick: (event) =>
      interactive() && container.value && gestures.doubleClick(input(event)),
    // Plain wheel and two-finger scroll pan; Ctrl or Cmd + wheel and trackpad pinch zoom.
    onWheel(event) {
      if (!container.value) return
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY / 300)
        studio.viewport.zoomTo(studio.viewport.state.value.zoom * factor, local(event))
      } else {
        studio.viewport.panBy(-event.deltaX, -event.deltaY)
      }
    },
  }

  const spaceTarget = (target: EventTarget | null): boolean => {
    if (isTextEntry(target)) return false
    const element = target as HTMLElement | null
    if (!element || element === document.body) return true
    return container.value?.contains(element) ?? false
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || !spaceTarget(event.target)) return
    event.preventDefault()
    if (!event.repeat) gestures.setSpace(true)
  }
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') gestures.setSpace(false)
  }
  const onBlur = (): void => {
    gestures.setSpace(false)
    gestures.cancel()
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  onScopeDispose(() => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', onBlur)
    gestures.cancel()
  })

  return { gestures, handlers }
}
