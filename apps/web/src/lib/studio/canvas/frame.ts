import type { DesignDocument, Element } from '@certinova/render'
import {
  boundsOf,
  boxCenter,
  boxCorners,
  rotatePoint,
  unionRects,
  type Box,
  type Point,
} from '@/lib/design/geometry.ts'

/** The box the handles sit on: one element's own box, or the bounds of several. */
export type Frame = Box

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
export type FrameTarget = Handle | 'rotate'

export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/** Direction of each handle from the frame centre, in the frame's own axes. */
export const HANDLE_DIRECTION: Readonly<Record<Handle, { x: -1 | 0 | 1; y: -1 | 0 | 1 }>> = {
  nw: { x: -1, y: -1 },
  n: { x: 0, y: -1 },
  ne: { x: 1, y: -1 },
  e: { x: 1, y: 0 },
  se: { x: 1, y: 1 },
  s: { x: 0, y: 1 },
  sw: { x: -1, y: 1 },
  w: { x: -1, y: 0 },
}

export function isCorner(handle: Handle): boolean {
  return handle.length === 2
}

/** Distance of the rotation handle above the frame, CSS px. */
export const ROTATE_OFFSET_PX = 24

export function selectionFrame(elements: readonly Element[]): Frame | null {
  if (elements.length === 0) return null
  if (elements.length === 1) {
    const { x, y, width, height, rotation } = elements[0]!
    return { x, y, width, height, rotation }
  }
  const bounds = unionRects(elements.map(boundsOf))!
  return { ...bounds, rotation: 0 }
}

export function frameOf(doc: DesignDocument, ids: readonly string[]): Frame | null {
  const chosen = new Set(ids)
  return selectionFrame(doc.elements.filter((e) => chosen.has(e.id)))
}

/** Handle positions in page pt, rotation applied. */
export function handlePoints(frame: Frame): Record<Handle, Point> {
  const centre = boxCenter(frame)
  const result = {} as Record<Handle, Point>
  for (const handle of HANDLES) {
    const d = HANDLE_DIRECTION[handle]
    const local = { x: centre.x + (d.x * frame.width) / 2, y: centre.y + (d.y * frame.height) / 2 }
    result[handle] = rotatePoint(local, centre, frame.rotation)
  }
  return result
}

/** Rotation handle position on screen: above the top edge, turning with the frame. */
export function rotateHandleScreen(frame: Frame, toScreen: (p: Point) => Point): Point {
  const top = toScreen(handlePoints(frame).n)
  const radians = (frame.rotation * Math.PI) / 180
  return {
    x: top.x + Math.sin(radians) * ROTATE_OFFSET_PX,
    y: top.y - Math.cos(radians) * ROTATE_OFFSET_PX,
  }
}

export interface HandleHitOptions {
  /** Hit radius around each handle, CSS px. Larger for touch. */
  readonly radius: number
  readonly rotate: boolean
  /** Frames this small on screen get corner handles only. */
  readonly minEdgeHandles?: number
}

/** The handle under a screen point, checked before elements so handles win over the page. */
export function hitFrame(
  frame: Frame,
  screen: Point,
  toScreen: (p: Point) => Point,
  options: HandleHitOptions,
): FrameTarget | null {
  const near = (p: Point) => Math.hypot(p.x - screen.x, p.y - screen.y) <= options.radius
  if (options.rotate && near(rotateHandleScreen(frame, toScreen))) return 'rotate'
  const points = handlePoints(frame)
  const [a, b, , d] = boxCorners(frame).map(toScreen) as [Point, Point, Point, Point]
  const side = Math.min(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(d.x - a.x, d.y - a.y))
  const edges = side >= (options.minEdgeHandles ?? 28)
  for (const handle of HANDLES) {
    if (!edges && !isCorner(handle)) continue
    if (near(toScreen(points[handle]))) return handle
  }
  return null
}

export function visibleHandles(frame: Frame, zoom: number, minEdgeHandles = 28): Handle[] {
  const side = Math.min(frame.width, frame.height) * zoom
  return HANDLES.filter((h) => isCorner(h) || side >= minEdgeHandles)
}

const CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'] as const

/** A resize cursor that matches the handle's direction on screen. */
export function handleCursor(handle: FrameTarget, rotation: number): string {
  if (handle === 'rotate') return 'grab'
  const d = HANDLE_DIRECTION[handle]
  const angle = (Math.atan2(d.x, -d.y) * 180) / Math.PI + rotation
  const step = Math.round((((angle % 180) + 180) % 180) / 45) % 4
  return CURSORS[step]!
}
