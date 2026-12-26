import type { FontRef } from '../design/types.ts'
import type { FontResolver, ResolvedFont } from '../fonts/resolver.ts'
import type { ShapedGlyph } from '../shaping/types.ts'
import type { Item } from './itemize.ts'
import { fallbackScript, isNeutral, isWhitespace } from './script.ts'

/** Glyphs of one font for `text[start, end)`. Glyph clusters are offsets into the full text. */
export interface Segment {
  readonly start: number
  readonly end: number
  readonly span: number
  readonly font: ResolvedFont
  readonly glyphs: readonly ShapedGlyph[]
}

/** Characters drawn with another font than the chosen one. `family` null: no font had them. */
export interface FallbackUse {
  readonly characters: string
  readonly family: string | null
}

export interface ShapeInput {
  readonly text: string
  readonly items: readonly Item[]
  /** Chosen font and requested ref per span. */
  readonly fonts: readonly ResolvedFont[]
  readonly refs: readonly FontRef[]
  readonly language: string
  readonly resolver: FontResolver
}

export interface ShapeOutput {
  readonly segments: Segment[]
  readonly fallbacks: FallbackUse[]
}

interface ClusterRange {
  readonly start: number
  readonly end: number
  readonly missing: boolean
}

/** Shapes `text[start, end)` item by item, with per-cluster fallback for missing glyphs. */
export async function shapeRange(
  input: ShapeInput,
  start: number,
  end: number,
): Promise<ShapeOutput> {
  const segments: Segment[] = []
  const fallbacks: FallbackUse[] = []
  for (const item of input.items) {
    const a = Math.max(item.start, start)
    const b = Math.min(item.end, end)
    if (a >= b) continue
    const font = input.fonts[item.span]
    const ref = input.refs[item.span]
    if (!font || !ref) throw new Error(`no font for span ${item.span}`)
    const glyphs = font.shaper.shape(input.text, a, b, { language: input.language })
    const clusters = clusterRanges(glyphs, a, b)
    if (!clusters.some((cluster) => cluster.missing)) {
      segments.push({ start: a, end: b, span: item.span, font, glyphs })
      continue
    }
    const fallback = await input.resolver.fallback(fallbackScript(item.script), ref)
    for (const piece of pieces(input.text, clusters)) {
      const own = { start: piece.start, end: piece.end, span: item.span }
      if (!piece.missing) {
        segments.push({ ...own, font, glyphs: within(glyphs, piece.start, piece.end) })
        continue
      }
      const text = input.text.slice(piece.start, piece.end)
      if (fallback.key === font.key) {
        segments.push({ ...own, font, glyphs: within(glyphs, piece.start, piece.end) })
        fallbacks.push({ characters: text, family: null })
        continue
      }
      const replaced = fallback.shaper.shape(input.text, piece.start, piece.end, {
        language: input.language,
      })
      segments.push({ ...own, font: fallback, glyphs: replaced })
      const slice = (c: ClusterRange) => input.text.slice(c.start, c.end)
      const ranges = clusterRanges(replaced, piece.start, piece.end)
      const drawn = ranges
        .filter((c) => !c.missing)
        .map(slice)
        .join('')
      const lost = ranges
        .filter((c) => c.missing)
        .map(slice)
        .join('')
      if (drawn) fallbacks.push({ characters: drawn, family: fallback.family })
      if (lost) fallbacks.push({ characters: lost, family: null })
    }
  }
  return { segments, fallbacks }
}

function within(glyphs: readonly ShapedGlyph[], start: number, end: number): ShapedGlyph[] {
  return glyphs.filter((glyph) => glyph.cluster >= start && glyph.cluster < end)
}

/** Cluster ranges in text order, each flagged when one of its glyphs is .notdef. */
export function clusterRanges(
  glyphs: readonly ShapedGlyph[],
  start: number,
  end: number,
): ClusterRange[] {
  const missing = new Map<number, boolean>()
  for (const glyph of glyphs) {
    missing.set(glyph.cluster, (missing.get(glyph.cluster) ?? false) || glyph.id === 0)
  }
  const starts = [...missing.keys()].sort((a, b) => a - b)
  if (starts[0] !== undefined && starts[0] > start) {
    missing.set(start, false)
    starts.unshift(start)
  }
  return starts.map((at, index) => ({
    start: at,
    end: starts[index + 1] ?? end,
    missing: missing.get(at) ?? false,
  }))
}

// Groups clusters into alternating kept and missing pieces. Neutral clusters (spaces,
// punctuation) between two missing ones go with them, so a fallback word keeps its own spacing.
function pieces(text: string, clusters: readonly ClusterRange[]): ClusterRange[] {
  const missing = clusters.map((cluster) => cluster.missing)
  const neutral = clusters.map((cluster) =>
    [...text.slice(cluster.start, cluster.end)].every(
      (char) => isNeutral(char) || isWhitespace(char),
    ),
  )
  for (let i = 0; i < clusters.length;) {
    if (missing[i] || !neutral[i]) {
      i++
      continue
    }
    let j = i
    while (j < clusters.length && !missing[j] && neutral[j]) j++
    if (i > 0 && missing[i - 1] && missing[j]) missing.fill(true, i, j)
    i = j
  }
  const out: ClusterRange[] = []
  clusters.forEach((cluster, index) => {
    const flag = missing[index] ?? false
    const last = out.at(-1)
    if (last && last.missing === flag) out[out.length - 1] = { ...last, end: cluster.end }
    else out.push({ start: cluster.start, end: cluster.end, missing: flag })
  })
  return out
}
