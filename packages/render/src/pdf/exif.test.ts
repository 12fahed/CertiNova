import { describe, expect, it } from 'vitest'
import { isTransposed, jpegOrientation, orientedImageMatrix } from './exif.ts'
import { PHOTO_JPEG, PHOTO_JPEG_EXIF_6 } from './testing/images.ts'

// Applies a matrix to a point of the image's unit square.
const apply = (m: readonly number[], u: number, v: number) => [
  m[0]! * u + m[2]! * v + m[4]!,
  m[1]! * u + m[3]! * v + m[5]!,
]

describe('EXIF orientation', () => {
  it('reads the orientation of a JPEG, 1 when there is none', () => {
    expect(jpegOrientation(PHOTO_JPEG_EXIF_6)).toBe(6)
    expect(jpegOrientation(PHOTO_JPEG)).toBe(1)
    expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 4]))).toBe(1)
  })

  it('maps the stored top-left pixel to where each orientation shows it', () => {
    // Stored top-left is (u, v) = (0, 1). Upright box: 10 × 20 at (0, 0), y down.
    const corner = (orientation: number) =>
      apply(orientedImageMatrix(orientation, 0, 0, 10, 20), 0, 1)
    expect(corner(1)).toEqual([0, 0])
    expect(corner(2)).toEqual([10, 0])
    expect(corner(3)).toEqual([10, 20])
    expect(corner(4)).toEqual([0, 20])
    expect(corner(5)).toEqual([0, 0])
    expect(corner(6)).toEqual([10, 0])
    expect(corner(7)).toEqual([10, 20])
    expect(corner(8)).toEqual([0, 20])
    expect([1, 2, 3, 4].some(isTransposed)).toBe(false)
    expect([5, 6, 7, 8].every(isTransposed)).toBe(true)
  })
})
