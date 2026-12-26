import type { Base, DesignDocument } from '@certinova/render'

export interface Point {
  readonly x: number
  readonly y: number
}

export type Box = Pick<Base, 'x' | 'y' | 'width' | 'height' | 'rotation'>

/** An axis-aligned rectangle in page pt. */
export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function boxCenter(box: Box): Point {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Rotates `point` clockwise (y down) by `degrees` around `center`. */
export function rotatePoint(point: Point, center: Point, degrees: number): Point {
  if (degrees % 360 === 0) return point
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const dx = point.x - center.x
  const dy = point.y - center.y
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos }
}

/** Corners in page pt, clockwise from top-left, with the element's rotation applied. */
export function boxCorners(box: Box): [Point, Point, Point, Point] {
  const center = boxCenter(box)
  const { x, y, width, height, rotation } = box
  const at = (px: number, py: number) => rotatePoint({ x: px, y: py }, center, rotation)
  return [at(x, y), at(x + width, y), at(x + width, y + height), at(x, y + height)]
}

export function containsPoint(box: Box, point: Point): boolean {
  const local = rotatePoint(point, boxCenter(box), -box.rotation)
  return (
    local.x >= box.x &&
    local.x <= box.x + box.width &&
    local.y >= box.y &&
    local.y <= box.y + box.height
  )
}

export interface HitOptions {
  /** Locked elements are skipped on the canvas; the layers list can still select them. */
  readonly includeLocked?: boolean
}

/** Visible elements under `point` (pt), top-most first. */
export function hitTestAll(doc: DesignDocument, point: Point, options: HitOptions = {}): string[] {
  const hits: string[] = []
  for (let i = doc.elements.length - 1; i >= 0; i--) {
    const element = doc.elements[i]!
    if (element.hidden || (element.locked && !options.includeLocked)) continue
    if (containsPoint(element, point)) hits.push(element.id)
  }
  return hits
}

/** The top-most visible element under `point` (pt), or null. */
export function hitTest(
  doc: DesignDocument,
  point: Point,
  options: HitOptions = {},
): string | null {
  return hitTestAll(doc, point, options)[0] ?? null
}

/** The axis-aligned bounds of a box, rotation included. */
export function boundsOf(box: Box): Rect {
  const corners = boxCorners(box)
  const xs = corners.map((p) => p.x)
  const ys = corners.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export function unionRects(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  const left = Math.min(...rects.map((r) => r.x))
  const top = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  )
}

/** The rectangle between two corner points, in any order. */
export function rectFromPoints(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  }
}

/** Angle in (-180, 180]. */
export function normalizeAngle(degrees: number): number {
  let angle = degrees % 360
  if (angle > 180) angle -= 360
  if (angle <= -180) angle += 360
  return Object.is(angle, -0) ? 0 : angle
}
