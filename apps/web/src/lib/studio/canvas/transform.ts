import type { Element } from '@certinova/render'
import { boxCenter, normalizeAngle, rotatePoint, type Point } from '@/lib/design/geometry.ts'
import { roundPt } from '@/lib/design/units.ts'
import { HANDLE_DIRECTION, isCorner, type Frame, type Handle } from './frame.ts'

/** Smallest side a resize leaves, pt. */
export const MIN_SIDE = 1
export const ROTATE_SNAP = 15

export interface ResizeOptions {
  /** Keep the width to height ratio (Shift, and always for QR codes). */
  readonly keepAspect: boolean
  /** Resize around the centre instead of the opposite handle (Alt). */
  readonly fromCenter: boolean
}

/**
 * The frame after dragging `handle` by `delta` (page pt). Works in the frame's own axes, so a
 * rotated frame resizes along its sides and the opposite handle (or the centre) stays put.
 */
export function resizeFrame(
  frame: Frame,
  handle: Handle,
  delta: Point,
  options: ResizeOptions,
): Frame {
  const dir = HANDLE_DIRECTION[handle]
  const local = rotatePoint(delta, { x: 0, y: 0 }, -frame.rotation)
  const factor = options.fromCenter ? 2 : 1
  let width = frame.width + dir.x * local.x * factor
  let height = frame.height + dir.y * local.y * factor

  if (options.keepAspect) {
    const ratio = frame.width / frame.height
    if (isCorner(handle)) {
      const sx = width / frame.width
      const sy = height / frame.height
      const scale = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy
      width = frame.width * scale
      height = frame.height * scale
    } else if (dir.x !== 0) {
      height = width / ratio
    } else {
      width = height * ratio
    }
    const scale = Math.max(1, MIN_SIDE / width, MIN_SIDE / height)
    width *= scale
    height *= scale
  } else {
    width = Math.max(MIN_SIDE, width)
    height = Math.max(MIN_SIDE, height)
  }

  const offset = options.fromCenter
    ? { x: 0, y: 0 }
    : { x: (dir.x * (width - frame.width)) / 2, y: (dir.y * (height - frame.height)) / 2 }
  const shift = rotatePoint(offset, { x: 0, y: 0 }, frame.rotation)
  const centre = boxCenter(frame)
  return {
    x: centre.x + shift.x - width / 2,
    y: centre.y + shift.y - height / 2,
    width,
    height,
    rotation: frame.rotation,
  }
}

function boxPatch(element: Element, box: Frame): Element {
  let width = Math.max(MIN_SIDE, box.width)
  let height = Math.max(MIN_SIDE, box.height)
  let { x, y } = box
  if (element.type === 'qr' && Math.abs(width - height) > 1e-9) {
    const side = Math.sqrt(width * height)
    x += (width - side) / 2
    y += (height - side) / 2
    width = side
    height = side
  }
  const side = element.type === 'qr' ? roundPt(width) : undefined
  return {
    ...element,
    x: roundPt(x),
    y: roundPt(y),
    width: side ?? roundPt(width),
    height: side ?? roundPt(height),
    rotation: roundPt(normalizeAngle(box.rotation)),
  }
}

/**
 * Maps elements from one frame to another. One element takes the frame as its box. Several scale
 * with the frame: centres move proportionally and each side scales along its own axis.
 */
export function applyFrame(start: readonly Element[], from: Frame, to: Frame): Element[] {
  if (start.length === 1 && from.rotation === start[0]!.rotation) {
    return [boxPatch(start[0]!, to)]
  }
  const sx = to.width / from.width
  const sy = to.height / from.height
  return start.map((element) => {
    const c = boxCenter(element)
    const centre = { x: to.x + (c.x - from.x) * sx, y: to.y + (c.y - from.y) * sy }
    const radians = (element.rotation * Math.PI) / 180
    const cos = Math.cos(radians)
    const sin = Math.sin(radians)
    const width = element.width * Math.hypot(sx * cos, sy * sin)
    const height = element.height * Math.hypot(sx * sin, sy * cos)
    return boxPatch(element, {
      x: centre.x - width / 2,
      y: centre.y - height / 2,
      width,
      height,
      rotation: element.rotation,
    })
  })
}

/** Degrees from `centre` to `point`, clockwise from the positive x axis (y down). */
export function angleAt(centre: Point, point: Point): number {
  return (Math.atan2(point.y - centre.y, point.x - centre.x) * 180) / Math.PI
}

/** The new rotation for a drag from `start` to `current` around `centre`. Shift snaps to 15°. */
export function rotationFor(
  centre: Point,
  start: Point,
  current: Point,
  startRotation: number,
  snap: boolean,
): number {
  let angle = startRotation + angleAt(centre, current) - angleAt(centre, start)
  if (snap) angle = Math.round(angle / ROTATE_SNAP) * ROTATE_SNAP
  return normalizeAngle(angle)
}

/** Turns elements around `centre` by `delta` degrees: positions orbit, rotations add up. */
export function rotateElements(start: readonly Element[], centre: Point, delta: number): Element[] {
  return start.map((element) => {
    const c = rotatePoint(boxCenter(element), centre, delta)
    return {
      ...element,
      x: roundPt(c.x - element.width / 2),
      y: roundPt(c.y - element.height / 2),
      rotation: roundPt(normalizeAngle(element.rotation + delta)),
    }
  })
}

/** Elements moved by (dx, dy) from where they started. */
export function translateElements(start: readonly Element[], dx: number, dy: number): Element[] {
  return start.map((e) => ({ ...e, x: roundPt(e.x + dx), y: roundPt(e.y + dy) }))
}
