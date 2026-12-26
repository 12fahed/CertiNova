import { SCRIPT_FALLBACKS, type FontScript } from '@certinova/fonts'
import { parseFontFamily } from '../design/refs.ts'
import type { FontRef } from '../design/types.ts'
import type { Shaper, ShaperFont, Variations } from '../shaping/types.ts'
import { checkFontData } from './sniff.ts'
import type { FontProvider, SceneFontSource, SubstitutionReason } from './types.ts'

export interface ResolvedFont {
  /** Key of this instance in `Scene.fonts`. */
  readonly key: string
  /** The family actually used, `bundled:<id>` or `asset:<sha256>`. */
  readonly family: string
  readonly source: SceneFontSource
  readonly shaper: ShaperFont
}

export interface FontResolution {
  readonly font: ResolvedFont
  readonly substitution?: SubstitutionReason
}

/** Turns FontRefs into shaper instances. Caches per ref, so a batch loads each file once. */
export class FontResolver {
  private readonly cache = new Map<string, Promise<FontResolution>>()

  constructor(
    private readonly provider: FontProvider,
    private readonly shaper: Shaper,
  ) {}

  resolve(ref: FontRef): Promise<FontResolution> {
    const cacheKey = `${ref.family}|${ref.weight}|${ref.italic}`
    let pending = this.cache.get(cacheKey)
    if (!pending) {
      pending = this.load(ref)
      this.cache.set(cacheKey, pending)
      pending.catch(() => this.cache.delete(cacheKey))
    }
    return pending
  }

  /** The bundled fallback for a script, at the weight and slant of `ref`. */
  async fallback(script: FontScript, ref: FontRef): Promise<ResolvedFont> {
    const family = `bundled:${SCRIPT_FALLBACKS[script]}`
    return (await this.resolve({ ...ref, family })).font
  }

  private async load(ref: FontRef): Promise<FontResolution> {
    const family = parseFontFamily(ref.family)
    if (family.kind === 'asset') return this.loadAsset(family.sha256, ref)
    const loaded = await this.provider.bundled.load({
      family: family.id,
      weight: ref.weight,
      italic: ref.italic,
    })
    if (!loaded) return this.substitute(ref, 'unknown-family')
    const variations: Variations = loaded.file.variable ? { wght: loaded.weight } : {}
    const font = this.instance(loaded.key, loaded.data, variations, ref.family, {
      kind: 'bundled',
      family: loaded.family.id,
      path: loaded.file.path,
    })
    return loaded.italicMatched ? { font } : { font, substitution: 'italic-unavailable' }
  }

  private async loadAsset(sha256: string, ref: FontRef): Promise<FontResolution> {
    const data = await this.provider.assets?.(sha256)
    if (!data) return this.substitute(ref, 'asset-missing')
    if (!checkFontData(data).ok) return this.substitute(ref, 'asset-invalid')
    const faceKey = `asset:${sha256}`
    return {
      font: this.instance(faceKey, data, { wght: ref.weight }, faceKey, { kind: 'asset', sha256 }),
    }
  }

  private async substitute(ref: FontRef, reason: SubstitutionReason): Promise<FontResolution> {
    return { font: await this.fallback('latn', ref), substitution: reason }
  }

  private instance(
    faceKey: string,
    data: Uint8Array,
    variations: Variations,
    family: string,
    source: SceneFontSource,
  ): ResolvedFont {
    const shaper = this.shaper.font(faceKey, data, variations)
    const query = Object.entries(shaper.variations)
      .map(([tag, value]) => `${tag}=${value}`)
      .join('&')
    return { key: query ? `${faceKey}?${query}` : faceKey, family, source, shaper }
  }
}
