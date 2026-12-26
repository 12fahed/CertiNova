/** EXIF orientation 1–8 of a JPEG (1 when absent or unreadable). */
export function jpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 2
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!
    const length = view.getUint16(at + 2)
    if (marker === 0xda || marker === 0xd9) break // image data: no more headers
    if (marker === 0xe1 && isExif(bytes, at + 4)) return tiffOrientation(view, at + 10)
    at += 2 + length
  }
  return 1
}

function isExif(bytes: Uint8Array, at: number): boolean {
  return String.fromCharCode(...bytes.subarray(at, at + 6)) === 'Exif\0\0'
}

function tiffOrientation(view: DataView, tiff: number): number {
  try {
    const little = view.getUint16(tiff) === 0x4949
    const u16 = (at: number) => view.getUint16(tiff + at, little)
    const ifd = view.getUint32(tiff + 4, little)
    const count = u16(ifd)
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12
      if (u16(entry) === 0x0112) {
        const value = u16(entry + 8)
        return value >= 1 && value <= 8 ? value : 1
      }
    }
  } catch {
    // Truncated EXIF: treat as upright.
  }
  return 1
}

type Six = readonly [number, number, number, number, number, number]

/**
 * Where image space (u right, v up, the unit square of a PDF image) lands in the upright image
 * (X right, Y down, also 0–1) for each EXIF orientation: [xu, xv, x0, yu, yv, y0].
 */
const ORIENTATIONS: Readonly<Record<number, Six>> = {
  1: [1, 0, 0, 0, -1, 1],
  2: [-1, 0, 1, 0, -1, 1],
  3: [-1, 0, 1, 0, 1, 0],
  4: [1, 0, 0, 0, 1, 0],
  5: [0, -1, 1, 1, 0, 0],
  6: [0, 1, 0, 1, 0, 0],
  7: [0, 1, 0, -1, 0, 1],
  8: [0, -1, 1, -1, 0, 1],
}

/** Orientations 5–8 swap width and height. */
export function isTransposed(orientation: number): boolean {
  return orientation >= 5
}

/**
 * The matrix that draws an image's unit square as the upright image filling the rectangle at
 * (left, top) of `width` × `height`, y down.
 */
export function orientedImageMatrix(
  orientation: number,
  left: number,
  top: number,
  width: number,
  height: number,
): [number, number, number, number, number, number] {
  const [xu, xv, x0, yu, yv, y0] = ORIENTATIONS[orientation] ?? ORIENTATIONS[1]!
  return [width * xu, height * yu, width * xv, height * yv, left + width * x0, top + height * y0]
}
