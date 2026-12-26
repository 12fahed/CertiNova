import type { FontProvider } from '../fonts/types.ts'

export interface PdfAsset {
  readonly bytes: Uint8Array
  /** `image/png`, `image/jpeg` or `application/pdf`. */
  readonly mime: string
}

/**
 * Bytes of an image, photo or PDF template, by the key the scene uses (the SHA-256, or the key
 * the photo resolver returned). Undefined when the asset is missing.
 */
export type PdfAssetLoader = (key: string) => Promise<PdfAsset | undefined>

export interface PdfResources {
  /** The provider the layout engine used: bundled fonts and uploaded font bytes. */
  readonly fonts: FontProvider
  readonly assets: PdfAssetLoader
}

export interface PdfMetadata {
  readonly title?: string
  readonly author?: string
  /** Default `CertiNova`. */
  readonly producer?: string
  /** Creation and modification date. None is written when omitted, so output depends only on input. */
  readonly date?: Date
}

export interface PdfSaveOptions {
  /** Signed verify URL, stored in XMP and the Info dictionary (one per file). */
  readonly record?: string
}
