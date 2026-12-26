export { paintScene } from './paint.ts'
export { prepareResources, templateKey } from './resources.ts'
export type { PdfBackground, PreparedResources, ResourceLoaders } from './resources.ts'
export { createResourceLoaders } from './loaders.ts'
export type {
  AssetData,
  AssetReader,
  CachingResourceLoaders,
  ResourceLoaderOptions,
} from './loaders.ts'
export { decodeImage } from './decode.ts'
export { MAX_TEMPLATE_PIXELS, createPdfRasterizer, rasterSize, scaleBucket } from './pdf-raster.ts'
export type { PdfBytesReader, PdfRasterOptions, PdfRasterizer } from './pdf-raster.ts'
export { defaultPdfWorkerSrc, importPdfJs } from './pdfjs.ts'
export type { PdfJs, PdfJsLoader } from './pdfjs.ts'
export { DEFAULT_GLYPH_CACHE_SIZE, GlyphPathCache, sharedGlyphCache } from './glyph-cache.ts'
export type { GlyphCacheStats } from './glyph-cache.ts'
export { PNG_SCALES, renderToCanvas, renderToPng } from './png.ts'
export type { PngOptions } from './png.ts'
export type { Canvas2D, PaintImage, PaintOptions, PaintResources } from './types.ts'
