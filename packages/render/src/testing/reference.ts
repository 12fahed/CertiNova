import { readFile } from 'node:fs/promises'
import { matchFont } from '@certinova/fonts'
import { fontFileUrl } from '@certinova/fonts'
import * as hb from 'harfbuzzjs'
import type { GlyphRun, Scene } from '../scene/types.ts'

/** Glyph IDs from shaping `text` on its own with harfbuzzjs, as the spike did. */
export async function referenceIds(
  family: string,
  weight: number,
  text: string,
  language: string,
): Promise<number[]> {
  const match = matchFont({ family, weight, italic: false })
  if (!match) throw new Error(family)
  const data = new Uint8Array(await readFile(fontFileUrl(match.file)))
  const font = new hb.Font(new hb.Face(new hb.Blob(data)))
  if (match.file.variable) font.setVariations([new hb.Variation('wght', match.weight)])
  const buffer = new hb.Buffer()
  buffer.addText(text)
  buffer.setLanguage(language)
  buffer.guessSegmentProperties()
  hb.shape(font, buffer)
  return buffer.getGlyphInfos().map((info) => info.codepoint)
}

export function textRuns(scene: Scene): GlyphRun[] {
  return scene.ops.flatMap((op) => (op.kind === 'text' ? op.runs : []))
}

export function glyphIds(scene: Scene): number[] {
  return textRuns(scene).flatMap((run) => run.glyphs.map((glyph) => glyph.id))
}
