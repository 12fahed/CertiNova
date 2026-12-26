import type { Font } from 'fontkit/core'
import { RenderError, RenderErrorCode } from '../../errors.ts'

export interface FontSubset {
  readonly bytes: Uint8Array
  /** Two bytes per CID: the glyph in `bytes`. TrueType only; CFF CIDs are glyph indexes. */
  readonly cidToGid?: Uint8Array
}

/** TrueType subset by glyph ID. `gids[cid]` is the source glyph of each CID; CID 0 is .notdef. */
export function subsetTrueType(font: Font, gids: readonly number[]): FontSubset {
  const subset = font.createSubset()
  const cidToGid = new Uint8Array(gids.length * 2)
  gids.forEach((gid, cid) => {
    const target = subset.includeGlyph(gid)
    cidToGid[cid * 2] = target >> 8
    cidToGid[cid * 2 + 1] = target & 0xff
  })
  return { bytes: subset.encode(), cidToGid }
}

/**
 * CID-keyed CFF subset where glyph index = CID. fontkit 3.1 numbers the subset's CIDs by glyph
 * index and dedupes glyphs, so the glyph list is set directly: a glyph used with two texts gets
 * two CIDs (and two copies of its charstring) and keeps both ToUnicode entries.
 */
export function subsetCff(font: Font, gids: readonly number[], key: string): FontSubset {
  const subset = font.createSubset() as unknown as { glyphs?: unknown; encode(): Uint8Array }
  if (!Array.isArray(subset.glyphs) || subset.glyphs[0] !== 0) {
    throw new RenderError(RenderErrorCode.FontFormatUnsupported, `font ${key}: cannot subset CFF`)
  }
  subset.glyphs.splice(0, subset.glyphs.length, ...gids)
  return { bytes: subset.encode() }
}
