export type Rgba = [number, number, number, number]

export interface Pixels {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
}

export function readPixels(canvas: OffscreenCanvas): Pixels {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { width: canvas.width, height: canvas.height, data }
}

export function pixelAt(pixels: Pixels, x: number, y: number): Rgba {
  const i = (Math.floor(y) * pixels.width + Math.floor(x)) * 4
  const d = pixels.data
  return [d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0, d[i + 3] ?? 0]
}

/** Bounding box of pixels that are not opaque white, or null when there are none. */
export function inkBox(pixels: Pixels) {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  const d = pixels.data
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      const i = (y * pixels.width + x) * 4
      if (d[i] === 255 && d[i + 1] === 255 && d[i + 2] === 255 && d[i + 3] === 255) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x + 1)
      bottom = Math.max(bottom, y + 1)
    }
  }
  return left === Infinity ? null : { left, top, right, bottom }
}

export interface PixelDiff {
  /** Largest channel difference over all pixels, 0–255. */
  readonly max: number
  /** Pixels with a channel difference above `threshold`. */
  readonly over: number
  /** Pixels that are not white in either image. */
  readonly ink: number
}

export function diffPixels(a: Pixels, b: Pixels, threshold: number): PixelDiff {
  if (a.width !== b.width || a.height !== b.height) throw new Error('size mismatch')
  let max = 0
  let over = 0
  let ink = 0
  for (let i = 0; i < a.data.length; i += 4) {
    let pixelMax = 0
    let white = true
    for (let c = 0; c < 4; c++) {
      const va = a.data[i + c] ?? 0
      const vb = b.data[i + c] ?? 0
      pixelMax = Math.max(pixelMax, Math.abs(va - vb))
      if (va !== 255 || vb !== 255) white = false
    }
    max = Math.max(max, pixelMax)
    if (pixelMax > threshold) over++
    if (!white) ink++
  }
  return { max, over, ink }
}

/** A `width × height` bitmap split into four solid quadrants: red, green / blue, yellow. */
export function quadrantBitmap(width: number, height: number): ImageBitmap {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  const halfW = width / 2
  const halfH = height / 2
  const fills: [string, number, number][] = [
    ['#FF0000', 0, 0],
    ['#00FF00', halfW, 0],
    ['#0000FF', 0, halfH],
    ['#FFFF00', halfW, halfH],
  ]
  for (const [color, x, y] of fills) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, halfW, halfH)
  }
  return canvas.transferToImageBitmap()
}

/** Width and height from a PNG's IHDR chunk. */
export function pngSize(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

export interface CompareOptions {
  /** Largest channel distance, 0–255, from the colours around the pixel in the other image. */
  readonly threshold: number
  /** Neighbourhood radius in px: 1 is the 3 × 3 block around the pixel. */
  readonly radius: number
}

export interface Comparison extends PixelDiff {
  /** Pixels that fail the neighbourhood test in either direction. */
  readonly mismatched: number
  /** `mismatched / ink`. */
  readonly fraction: number
  /** Mismatches in red over a faded copy of `a`. */
  readonly diff: Pixels
}

/**
 * Compares two renders of the same page. Rasterisers place edges up to a pixel apart and blend
 * them differently, so a pixel matches when each channel lies within `threshold` of the range
 * that channel spans in the other image's neighbourhood: a blended edge pixel matches the crisp
 * edge next to it, while a shifted, missing or different shape leaves pixels with no
 * neighbourhood to fall into.
 */
export function comparePixels(a: Pixels, b: Pixels, options: CompareOptions): Comparison {
  const exact = diffPixels(a, b, options.threshold)
  const { width, height } = a
  const out = new Uint8ClampedArray(a.data.length)
  let mismatched = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!withinNeighbours(a, i, b, x, y, options) || !withinNeighbours(b, i, a, x, y, options)) {
        mismatched++
        out.set([255, 0, 0, 255], i)
      } else {
        const grey = 255 - Math.round((255 - luma(a.data, i)) * 0.25)
        out.set([grey, grey, grey, 255], i)
      }
    }
  }
  return {
    ...exact,
    mismatched,
    fraction: exact.ink === 0 ? 0 : mismatched / exact.ink,
    diff: { width, height, data: out },
  }
}

function withinNeighbours(
  from: Pixels,
  i: number,
  to: Pixels,
  x: number,
  y: number,
  { threshold, radius }: CompareOptions,
): boolean {
  const x0 = Math.max(0, x - radius)
  const x1 = Math.min(to.width - 1, x + radius)
  const y0 = Math.max(0, y - radius)
  const y1 = Math.min(to.height - 1, y + radius)
  for (let c = 0; c < 4; c++) {
    const value = from.data[i + c] ?? 0
    let lo = 255
    let hi = 0
    for (let ny = y0; ny <= y1; ny++) {
      for (let nx = x0; nx <= x1; nx++) {
        const v = to.data[(ny * to.width + nx) * 4 + c] ?? 0
        if (v < lo) lo = v
        if (v > hi) hi = v
      }
    }
    if (value < lo - threshold || value > hi + threshold) return false
  }
  return true
}

function luma(data: Uint8ClampedArray, i: number): number {
  return 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0)
}

export async function encodePng(pixels: Pixels): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(pixels.width, pixels.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.data), pixels.width), 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return new Uint8Array(await blob.arrayBuffer())
}

export async function decodePng(png: Uint8Array): Promise<Pixels> {
  const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2d context')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return readPixels(canvas)
}
