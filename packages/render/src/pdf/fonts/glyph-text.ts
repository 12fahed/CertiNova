import type { GlyphRun } from '../../scene/types.ts'

/**
 * Text for glyphs beyond their cluster's code points (Noto draws ई and ऐ as two glyphs).
 * An unmapped glyph would extract as its raw CID; pdf.js skips format characters (\p{Cf}),
 * and poppler and Acrobat read the run's ActualText instead.
 */
export const EXTRA_GLYPH_TEXT = '\u2060'

/**
 * The text each glyph stands for, so that joining them in drawing order gives the run text.
 * Inside a cluster, glyph i (in drawing order) gets code point i and the last glyph the rest.
 */
export function glyphTexts(run: GlyphRun): string[] {
  const members = new Map<number, number[]>()
  run.glyphs.forEach((glyph, index) => {
    const list = members.get(glyph.c)
    if (list) list.push(index)
    else members.set(glyph.c, [index])
  })
  const out = new Array<string>(run.glyphs.length).fill('')
  for (const [cluster, indexes] of members) {
    const points = [...(run.clusters[cluster] ?? '')]
    const last = Math.min(indexes.length, points.length) - 1
    indexes.forEach((glyphIndex, j) => {
      if (j < last) out[glyphIndex] = points[j]!
      else if (j === last) out[glyphIndex] = points.slice(j).join('')
      else out[glyphIndex] = EXTRA_GLYPH_TEXT
    })
  }
  return out
}
