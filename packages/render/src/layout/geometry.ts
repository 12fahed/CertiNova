import { round } from '../scene/round.ts'
import type { Matrix, Rect } from '../scene/types.ts'

export interface Size {
  readonly width: number
  readonly height: number
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** Rotation by `degrees` clockwise (y down) around the centre of `box`. */
export function rotationAround(box: Rect, degrees: number): Matrix {
  const turn = ((degrees % 360) + 360) % 360
  if (turn === 0) return IDENTITY
  const radians = (turn * Math.PI) / 180
  const cos = snap(Math.cos(radians))
  const sin = snap(Math.sin(radians))
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  return [cos, sin, -sin, cos, round(cx - cos * cx + sin * cy), round(cy - sin * cx - cos * cy)]
}

// Removes float noise such as cos(90°) = 6e-17.
function snap(value: number): number {
  const rounded = Math.round(value * 1e12) / 1e12
  return Object.is(rounded, -0) ? 0 : rounded
}

export interface Placement {
  /** Part of the image, in image pixels. */
  readonly src: Rect
  /** Target, in pt. */
  readonly dest: Rect
}

/** Places an image of `image` pixels in `box` with an image fit mode. */
export function fitImage(image: Size, box: Rect, fit: 'contain' | 'cover' | 'stretch'): Placement {
  const full = { x: 0, y: 0, width: image.width, height: image.height }
  if (fit === 'stretch') return { src: full, dest: roundRect(box) }
  const scaleX = box.width / image.width
  const scaleY = box.height / image.height
  if (fit === 'contain') {
    const scale = Math.min(scaleX, scaleY)
    const width = image.width * scale
    const height = image.height * scale
    return {
      src: full,
      dest: roundRect({
        x: box.x + (box.width - width) / 2,
        y: box.y + (box.height - height) / 2,
        width,
        height,
      }),
    }
  }
  const scale = Math.max(scaleX, scaleY)
  const width = box.width / scale
  const height = box.height / scale
  return {
    src: roundRect({
      x: (image.width - width) / 2,
      y: (image.height - height) / 2,
      width,
      height,
    }),
    dest: roundRect(box),
  }
}

export function roundRect(rect: Rect): Rect {
  return {
    x: round(rect.x),
    y: round(rect.y),
    width: round(rect.width),
    height: round(rect.height),
  }
}
