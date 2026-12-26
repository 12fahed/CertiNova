import { browserCodec, imagePixels, webpToPng, type ImageCodec } from './image-convert.ts'
import { MIME, type FileFormat } from './template-file.ts'

export interface PreparedImage {
  readonly name: string
  readonly mime: 'image/png' | 'image/jpeg'
  readonly bytes: Uint8Array
  readonly pixels: { readonly width: number; readonly height: number }
  readonly convertedFromWebp: boolean
}

export type ImageResult =
  | { readonly ok: true; readonly image: PreparedImage }
  | { readonly ok: false; readonly message: string }

/** Decodes a checked PNG, JPEG or WebP file; WebP becomes PNG. */
export async function prepareImageBytes(
  name: string,
  bytes: Uint8Array,
  format: Exclude<FileFormat, 'pdf'>,
  codec: ImageCodec = browserCodec,
): Promise<ImageResult> {
  try {
    if (format === 'webp') {
      const png = await webpToPng(bytes, codec)
      return {
        ok: true,
        image: {
          name: name.replace(/\.webp$/i, '.png'),
          mime: 'image/png',
          bytes: png.bytes,
          pixels: { width: png.width, height: png.height },
          convertedFromWebp: true,
        },
      }
    }
    const mime = MIME[format] as 'image/png' | 'image/jpeg'
    const pixels = await imagePixels(bytes, mime, codec)
    return { ok: true, image: { name, mime, bytes, pixels, convertedFromWebp: false } }
  } catch {
    return { ok: false, message: `“${name}” could not be opened as an image.` }
  }
}
