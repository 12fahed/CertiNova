import type { Matrix } from '../scene/types.ts'
import type { GlyphPathCache } from './glyph-cache.ts'

export type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** A decoded image the painter can draw synchronously. */
export type PaintImage = ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas

/** Decoded resources of one scene, from `prepareResources`. */
export interface PaintResources {
  /** Images and photos by asset key (`ImageOp.asset`, image background `asset`). */
  readonly images: ReadonlyMap<string, PaintImage>
  /** Rasterised PDF template pages by `templateKey(asset, page)`. */
  readonly templates: ReadonlyMap<string, PaintImage>
}

export interface PaintOptions {
  /** Device pixels per pt. Default 1. */
  readonly scale?: number
  /** Applied after `scale`, in device pixels: pan and zoom in the studio. */
  readonly view?: Matrix
  /** Glyph path cache. Default: one cache shared by every call in this realm. */
  readonly glyphs?: GlyphPathCache
}
