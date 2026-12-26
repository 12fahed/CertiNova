import { GenerationalCache, forgetOnFailure } from './cache.ts'
import { decodeImage } from './decode.ts'
import { createPdfRasterizer, type PdfRasterOptions } from './pdf-raster.ts'
import type { ResourceLoaders } from './resources.ts'
import type { PaintImage } from './types.ts'

export interface AssetData {
  readonly bytes: Uint8Array
  readonly mime: string
}

/** Bytes of an image, photo or PDF template by asset key, or undefined when there is none. */
export type AssetReader = (key: string) => Promise<AssetData | undefined>

export interface ResourceLoaderOptions {
  readonly asset: AssetReader
  /** pdf.js setup for PDF templates. pdf.js is imported only when a scene has one. */
  readonly pdf?: PdfRasterOptions
  /** Decoded images kept, between this and twice this. Default 64. */
  readonly maxImages?: number
}

export interface CachingResourceLoaders extends Required<ResourceLoaders> {
  /** True once pdf.js has been imported. */
  readonly pdfLoaded: boolean
  /** Closes cached bitmaps and destroys pdf.js documents and its worker. */
  dispose(): Promise<void>
}

/**
 * Loaders that decode with `createImageBitmap` and rasterise PDF pages with pdf.js, caching both
 * across scenes: one per studio session, export batch or worker.
 */
export function createResourceLoaders(options: ResourceLoaderOptions): CachingResourceLoaders {
  const images = new GenerationalCache<string, Promise<PaintImage | undefined>>(
    options.maxImages ?? 64,
  )
  const pdf = createPdfRasterizer(options.pdf)

  return {
    get pdfLoaded() {
      return pdf.loaded
    },
    image(key) {
      let image = images.get(key)
      if (!image) {
        image = options.asset(key).then((data) => data && decodeImage(data.bytes, data.mime))
        images.set(key, image)
        forgetOnFailure(images, key, image)
      }
      return image
    },
    template(background, scale) {
      return pdf.rasterize(
        background,
        scale,
        async () => (await options.asset(background.asset))?.bytes,
      )
    },
    async dispose() {
      const pending = images.values()
      images.clear()
      for (const image of await Promise.allSettled(pending)) {
        if (image.status === 'fulfilled' && image.value instanceof ImageBitmap) image.value.close()
      }
      await pdf.dispose()
    },
  }
}
