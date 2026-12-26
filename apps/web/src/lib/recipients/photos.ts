import type { RecipientPhotoInput } from '@certinova/storage'
import {
  browserCodec,
  imagePixels,
  webpToPng,
  type DecodedImage,
  type ImageCodec,
} from '@/lib/templates/image-convert.ts'
import type { PhotoFile } from './photo-files.ts'

export type PhotoMime = 'image/png' | 'image/jpeg'

/** Decode, PNG encode, and a resized encode. Browser by default, mocked in Node tests. */
export interface PhotoCodec extends ImageCodec {
  encode(
    image: DecodedImage,
    width: number,
    height: number,
    mime: PhotoMime,
    quality: number,
  ): Promise<Uint8Array>
}

export interface PreparedPhoto {
  /** Base name of the stored photo; a WebP gets a .png name. */
  readonly fileName: string
  readonly mime: PhotoMime
  readonly bytes: Uint8Array
  readonly width: number
  readonly height: number
  /** Where it came from in the ZIP or folder. */
  readonly sourcePath: string
  readonly resized: boolean
  readonly convertedFromWebp: boolean
}

export interface FailedPhoto {
  readonly path: string
  readonly reason: 'unreadable'
}

export interface PrepareOptions {
  readonly codec?: PhotoCodec
  /** Long side in pixels; larger photos are scaled down. */
  readonly maxSide?: number
  /** JPEG quality, 0 to 1. */
  readonly quality?: number
  readonly signal?: AbortSignal
  onProgress?(done: number, total: number): void
}

export const MAX_PHOTO_SIDE = 1600
export const PHOTO_JPEG_QUALITY = 0.9

export function baseName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path
}

export function fitInside(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scaled: scale < 1,
  }
}

async function prepareOne(
  file: PhotoFile,
  codec: PhotoCodec,
  maxSide: number,
  quality: number,
): Promise<PreparedPhoto> {
  let name = baseName(file.path)
  let bytes = file.bytes
  const mime: PhotoMime = file.format === 'jpeg' ? 'image/jpeg' : 'image/png'
  let size: { width: number; height: number }
  const webp = file.format === 'webp'
  if (webp) {
    const png = await webpToPng(bytes, codec)
    bytes = png.bytes
    size = png
    name = name.replace(/\.webp$/i, '') + '.png'
  } else {
    size = await imagePixels(bytes, mime, codec)
  }
  if (size.width <= 0 || size.height <= 0) throw new Error('The image has no pixels')

  const target = fitInside(size.width, size.height, maxSide)
  if (!target.scaled) {
    return {
      fileName: name,
      mime,
      bytes,
      ...size,
      sourcePath: file.path,
      resized: false,
      convertedFromWebp: webp,
    }
  }
  const image = await codec.decode(bytes, mime)
  try {
    bytes = await codec.encode(image, target.width, target.height, mime, quality)
  } finally {
    image.close?.()
  }
  return {
    fileName: name,
    mime,
    bytes,
    width: target.width,
    height: target.height,
    sourcePath: file.path,
    resized: true,
    convertedFromWebp: webp,
  }
}

/**
 * P5.7: decodes each photo, turns WebP into PNG and scales photos over `maxSide` down, keeping
 * PNG or JPEG. One at a time, to keep memory low.
 */
export async function preparePhotos(
  files: readonly PhotoFile[],
  options: PrepareOptions = {},
): Promise<{ photos: PreparedPhoto[]; failed: FailedPhoto[] }> {
  const codec = options.codec ?? browserPhotoCodec
  const maxSide = options.maxSide ?? MAX_PHOTO_SIDE
  const quality = options.quality ?? PHOTO_JPEG_QUALITY
  const photos: PreparedPhoto[] = []
  const failed: FailedPhoto[] = []
  for (const [i, file] of files.entries()) {
    options.signal?.throwIfAborted()
    try {
      photos.push(await prepareOne(file, codec, maxSide, quality))
    } catch {
      failed.push({ path: file.path, reason: 'unreadable' })
    }
    options.onProgress?.(i + 1, files.length)
  }
  return { photos, failed }
}

/** The shape storage's `putPhotos` takes. */
export function photoInput(photo: PreparedPhoto): RecipientPhotoInput {
  return {
    fileName: photo.fileName,
    mime: photo.mime,
    bytes: photo.bytes,
    width: photo.width,
    height: photo.height,
  }
}

function makeCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function canvasBlob(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  type: PhotoMime,
  quality: number,
): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality })
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Image encoding failed'))),
      type,
      quality,
    ),
  )
}

export const browserPhotoCodec: PhotoCodec = {
  ...browserCodec,
  async encode(image, width, height, mime, quality) {
    const canvas = makeCanvas(width, height)
    const context = canvas.getContext('2d') as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
    if (!context) throw new Error('No 2D canvas')
    context.imageSmoothingQuality = 'high'
    context.drawImage(image as ImageBitmap, 0, 0, width, height)
    const blob = await canvasBlob(canvas, mime, quality)
    return new Uint8Array(await blob.arrayBuffer())
  },
}
