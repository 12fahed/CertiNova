export interface DecodedImage {
  readonly width: number
  readonly height: number
  close?(): void
}

/** Browser APIs used to decode and re-encode, so the logic can be tested without them. */
export interface ImageCodec {
  decode(bytes: Uint8Array, mime: string): Promise<DecodedImage>
  encodePng(image: DecodedImage): Promise<Uint8Array>
}

export interface ConvertedImage {
  readonly bytes: Uint8Array
  readonly width: number
  readonly height: number
}

/** WebP to PNG: PDF cannot embed WebP, so assets are stored as PNG (FORMAT.md). */
export async function webpToPng(
  bytes: Uint8Array,
  codec: ImageCodec = browserCodec,
): Promise<ConvertedImage> {
  const image = await codec.decode(bytes, 'image/webp')
  try {
    if (image.width <= 0 || image.height <= 0) throw new Error('The image has no pixels')
    return { bytes: await codec.encodePng(image), width: image.width, height: image.height }
  } finally {
    image.close?.()
  }
}

/** Pixel size after EXIF orientation, as the render engine sees it. */
export async function imagePixels(
  bytes: Uint8Array,
  mime: string,
  codec: ImageCodec = browserCodec,
): Promise<{ width: number; height: number }> {
  const image = await codec.decode(bytes, mime)
  const size = { width: image.width, height: image.height }
  image.close?.()
  return size
}

function makeCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function canvasToPng(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' })
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))),
      'image/png',
    ),
  )
}

export const browserCodec: ImageCodec = {
  decode: (bytes, mime) =>
    createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), {
      imageOrientation: 'from-image',
    }),
  async encodePng(image) {
    const canvas = makeCanvas(image.width, image.height)
    const context = canvas.getContext('2d') as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (!context) throw new Error('No 2D canvas')
    context.drawImage(image as ImageBitmap, 0, 0)
    const blob = await canvasToPng(canvas)
    return new Uint8Array(await blob.arrayBuffer())
  },
}
