import type { Matrix } from '@certinova/render'
import type { Point } from '@/lib/design/geometry.ts'
import type { PageSize } from '@/lib/design/paper.ts'

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8
/** Stops for the zoom buttons and shortcuts. */
export const ZOOM_STOPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8] as const
/** Space around the page when it is fitted, CSS px. */
export const FIT_PADDING = 32

/**
 * Where the page sits on screen. A point `p` in page pt is at `p × zoom + pan` CSS px inside the
 * canvas element. Zoom 1 draws 1 pt as 1 CSS px.
 */
export interface ViewportState {
  readonly zoom: number
  readonly panX: number
  readonly panY: number
}

export interface ViewSize {
  /** CSS px. */
  readonly width: number
  readonly height: number
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function ptToScreen(view: ViewportState, point: Point): Point {
  return { x: point.x * view.zoom + view.panX, y: point.y * view.zoom + view.panY }
}

export function screenToPt(view: ViewportState, point: Point): Point {
  return { x: (point.x - view.panX) / view.zoom, y: (point.y - view.panY) / view.zoom }
}

/** The page centred in `size`, as large as fits inside the padding. */
export function fitPage(page: PageSize, size: ViewSize, padding = FIT_PADDING): ViewportState {
  const room = (side: number) => Math.max(1, side - padding * 2)
  const zoom = clampZoom(Math.min(room(size.width) / page.width, room(size.height) / page.height))
  return centred(page, size, zoom)
}

export function centred(page: PageSize, size: ViewSize, zoom: number): ViewportState {
  return {
    zoom,
    panX: (size.width - page.width * zoom) / 2,
    panY: (size.height - page.height * zoom) / 2,
  }
}

/** Zooms so the screen point `anchor` (CSS px) keeps showing the same page point. */
export function zoomAt(view: ViewportState, zoom: number, anchor: Point): ViewportState {
  const next = clampZoom(zoom)
  const at = screenToPt(view, anchor)
  return { zoom: next, panX: anchor.x - at.x * next, panY: anchor.y - at.y * next }
}

/** The next zoom stop above (1) or below (−1) `zoom`. */
export function nextZoomStop(zoom: number, direction: 1 | -1): number {
  const epsilon = 1e-3
  if (direction > 0) return ZOOM_STOPS.find((stop) => stop > zoom + epsilon) ?? MAX_ZOOM
  return [...ZOOM_STOPS].reverse().find((stop) => stop < zoom - epsilon) ?? MIN_ZOOM
}

/** `paintScene` options for a canvas of `dpr` device px per CSS px. */
export function paintTransform(view: ViewportState, dpr: number): { scale: number; view: Matrix } {
  return { scale: view.zoom * dpr, view: [1, 0, 0, 1, view.panX * dpr, view.panY * dpr] }
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`
}
