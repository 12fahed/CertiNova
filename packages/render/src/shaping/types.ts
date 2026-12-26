/** One shaped glyph. All values are in font units. */
export interface ShapedGlyph {
  readonly id: number
  /** UTF-16 offset of the glyph's cluster in the text passed to `shape`. */
  readonly cluster: number
  readonly xAdvance: number
  readonly yAdvance: number
  readonly xOffset: number
  readonly yOffset: number
}

export interface FontMetrics {
  readonly upem: number
  /** Font units, positive above the baseline. */
  readonly ascender: number
  /** Font units, negative below the baseline. */
  readonly descender: number
  readonly lineGap: number
}

/** Axis tag to value, for example `{ wght: 600 }`. */
export type Variations = Readonly<Record<string, number>>

export interface ShapeOptions {
  /** BCP 47 language, for example `hi` or `mr`. */
  readonly language: string
}

/** A font instance (face plus variation values) ready to shape. */
export interface ShaperFont {
  readonly metrics: FontMetrics
  /** The variation values applied, clamped to the face's axes. Empty for static fonts. */
  readonly variations: Variations
  /** True when the outlines are TrueType (`glyf`), false for CFF. */
  readonly trueType: boolean
  /**
   * Shapes `text[start, end)` with the rest of `text` as context. HarfBuzz guesses the script and
   * direction from the item.
   */
  shape(text: string, start: number, end: number, options: ShapeOptions): ShapedGlyph[]
  hasGlyph(codePoint: number): boolean
  /** SVG path data in font units, y up. Empty for blank glyphs. */
  glyphPath(id: number): string
}

export interface Shaper {
  /**
   * Returns the instance for `faceKey` with `variations`, creating it on first use. `data` is
   * only read the first time a face key is seen.
   */
  font(faceKey: string, data: Uint8Array, variations: Variations): ShaperFont
  /** Drops cached faces so their memory can be reclaimed. */
  clear(): void
}
