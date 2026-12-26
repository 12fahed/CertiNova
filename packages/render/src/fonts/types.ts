import type { FontSource } from '@certinova/fonts'

/** Returns the bytes of an uploaded font by SHA-256, or undefined when the asset is missing. */
export type FontAssetLoader = (sha256: string) => Promise<Uint8Array | undefined>

export interface FontProvider {
  readonly bundled: FontSource
  readonly assets?: FontAssetLoader
}

/** Where painters get the font file of a scene font. */
export type SceneFontSource =
  | { readonly kind: 'bundled'; readonly family: string; readonly path: string }
  | { readonly kind: 'asset'; readonly sha256: string }

export type SubstitutionReason =
  'unknown-family' | 'italic-unavailable' | 'asset-missing' | 'asset-invalid'
