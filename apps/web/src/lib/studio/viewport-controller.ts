import { computed, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import type { Point } from '@/lib/design/geometry.ts'
import type { PageSize } from '@/lib/design/paper.ts'
import {
  centred,
  fitPage,
  nextZoomStop,
  ptToScreen,
  screenToPt,
  zoomAt,
  type ViewSize,
  type ViewportState,
} from './viewport.ts'

/**
 * The studio's view of the page. The canvas paints with `state`; overlays (selection handles,
 * stage B) place themselves with `ptToScreen`. Pointer input maps back with `screenToPt`.
 */
export interface ViewportController {
  readonly state: ComputedRef<ViewportState>
  /** Size of the canvas element, CSS px. */
  readonly size: ComputedRef<ViewSize>
  /** True while the page follows the window size (after Fit, until the user zooms). */
  readonly fitted: Readonly<Ref<boolean>>
  setSize(size: ViewSize): void
  fit(): void
  zoomIn(anchor?: Point): void
  zoomOut(anchor?: Point): void
  zoomTo(zoom: number, anchor?: Point): void
  panBy(dx: number, dy: number): void
  ptToScreen(point: Point): Point
  screenToPt(point: Point): Point
}

export function createViewportController(page: () => PageSize | null): ViewportController {
  const size = shallowRef<ViewSize>({ width: 0, height: 0 })
  const state = shallowRef<ViewportState>({ zoom: 1, panX: 0, panY: 0 })
  const fitted = ref(true)

  const centre = (): Point => ({ x: size.value.width / 2, y: size.value.height / 2 })
  const hasRoom = (): boolean => size.value.width > 0 && size.value.height > 0

  function fit(): void {
    fitted.value = true
    const current = page()
    if (current && hasRoom()) state.value = fitPage(current, size.value)
  }

  function zoomTo(zoom: number, anchor: Point = centre()): void {
    fitted.value = false
    state.value = zoomAt(state.value, zoom, anchor)
  }

  // A new page size (another template) keeps the zoom but re-centres, or refits.
  watch(
    () => {
      const current = page()
      return current ? `${current.width}x${current.height}` : ''
    },
    () => {
      const current = page()
      if (!current || !hasRoom()) return
      if (fitted.value) fit()
      else state.value = centred(current, size.value, state.value.zoom)
    },
  )

  return {
    state: computed(() => state.value),
    size: computed(() => size.value),
    fitted,
    setSize(next) {
      const previous = size.value
      if (previous.width === next.width && previous.height === next.height) return
      size.value = next
      if (fitted.value) fit()
      else
        state.value = {
          ...state.value,
          panX: state.value.panX + (next.width - previous.width) / 2,
          panY: state.value.panY + (next.height - previous.height) / 2,
        }
    },
    fit,
    zoomIn: (anchor) => zoomTo(nextZoomStop(state.value.zoom, 1), anchor),
    zoomOut: (anchor) => zoomTo(nextZoomStop(state.value.zoom, -1), anchor),
    zoomTo,
    panBy(dx, dy) {
      fitted.value = false
      state.value = { ...state.value, panX: state.value.panX + dx, panY: state.value.panY + dy }
    },
    ptToScreen: (point) => ptToScreen(state.value, point),
    screenToPt: (point) => screenToPt(state.value, point),
  }
}
