import { GenerationalCache } from './cache.ts'

export const DEFAULT_GLYPH_CACHE_SIZE = 4096

export interface GlyphCacheStats {
  readonly hits: number
  readonly misses: number
  readonly size: number
}

/**
 * Path2D objects built from `scene.outlines`, keyed by font key and glyph ID. Outlines are in font
 * units and independent of size, so one path serves every size and colour of a glyph.
 */
export class GlyphPathCache {
  readonly #paths: GenerationalCache<string, Path2D | null>
  readonly #create: (d: string) => Path2D
  #hits = 0
  #misses = 0

  constructor(
    limit = DEFAULT_GLYPH_CACHE_SIZE,
    create: (d: string) => Path2D = (d) => new Path2D(d),
  ) {
    this.#paths = new GenerationalCache(limit)
    this.#create = create
  }

  /** The path of a glyph, null for an empty outline (a space), undefined when there is none. */
  get(
    font: string,
    id: number,
    outlines: Readonly<Record<number, string>>,
  ): Path2D | null | undefined {
    const key = `${font}\u0000${id}`
    const cached = this.#paths.get(key)
    if (cached !== undefined) {
      this.#hits++
      return cached
    }
    const d = outlines[id]
    if (d === undefined) return undefined
    this.#misses++
    const path = d === '' ? null : this.#create(d)
    this.#paths.set(key, path)
    return path
  }

  stats(): GlyphCacheStats {
    return { hits: this.#hits, misses: this.#misses, size: this.#paths.size }
  }

  clear(): void {
    this.#paths.clear()
    this.#hits = 0
    this.#misses = 0
  }
}

let shared: GlyphPathCache | undefined

/** The cache `paintScene` uses when no `glyphs` option is given. */
export function sharedGlyphCache(): GlyphPathCache {
  shared ??= new GlyphPathCache()
  return shared
}
