import { PDFName, PDFString, type PDFContext, type PDFRef } from 'pdf-lib'
import type { LoadedFace } from './load-font.ts'
import { subsetCff, subsetTrueType } from './subset.ts'
import { toUnicodeCMap } from './to-unicode.ts'

const MAX_CID = 0xffff
// FontDescriptor flags: symbolic (glyphs addressed by CID) and italic.
const SYMBOLIC = 4
const ITALIC = 64

/**
 * One Type0 font per scene font key in a document. CIDs are our own: one per (glyph ID, text)
 * pair, so ToUnicode can map the same glyph to different text in different clusters.
 * Collect CIDs while painting, then call `finish` once before saving.
 */
export class EmbeddedFont {
  private reference: PDFRef | undefined
  private readonly cids = new Map<string, number>()
  private readonly gids: number[] = [0]
  private readonly texts: string[] = ['']
  private readonly widths: number[]
  private readonly advanceCache = new Map<number, number>()
  private readonly scale: number

  constructor(
    private readonly context: PDFContext,
    private readonly face: LoadedFace,
    readonly key: string,
  ) {
    this.scale = 1000 / face.font.unitsPerEm
    this.widths = [this.advance(0)]
  }

  /** The Type0 font object. Allocated on first use, so unused fonts write nothing. */
  get ref(): PDFRef {
    this.reference ??= this.context.nextRef()
    return this.reference
  }

  get cidCount(): number {
    return this.gids.length
  }

  cid(gid: number, text: string): number {
    const id = `${gid}\u0000${text}`
    let cid = this.cids.get(id)
    if (cid === undefined) {
      cid = this.gids.length
      if (cid > MAX_CID) throw new Error(`font ${this.key}: more than ${MAX_CID} CIDs`)
      this.cids.set(id, cid)
      this.gids.push(gid)
      this.texts.push(text)
      this.widths.push(this.advance(gid))
    }
    return cid
  }

  /** Advance of a CID in thousandths of an em, as written to W. */
  width(cid: number): number {
    return this.widths[cid] ?? 0
  }

  finish(): void {
    if (!this.reference) return
    const { context, face } = this
    const { font } = face
    const name = PDFName.of(
      `${subsetTag(this.key, this.gids, this.texts)}+${this.postscriptName()}`,
    )
    const cff = face.outlines === 'cff'
    const subset = cff ? subsetCff(font, this.gids, this.key) : subsetTrueType(font, this.gids)
    const fontFile = cff
      ? context.flateStream(subset.bytes, { Subtype: 'CIDFontType0C' })
      : context.flateStream(subset.bytes, { Length1: subset.bytes.length })
    const s = this.scale
    const descriptor = context.obj({
      Type: 'FontDescriptor',
      FontName: name,
      Flags: SYMBOLIC | (font.italicAngle !== 0 ? ITALIC : 0),
      FontBBox: [font.bbox.minX, font.bbox.minY, font.bbox.maxX, font.bbox.maxY].map((v) =>
        Math.round(v * s),
      ),
      ItalicAngle: font.italicAngle,
      Ascent: Math.round(font.ascent * s),
      Descent: Math.round(font.descent * s),
      CapHeight: Math.round((font.capHeight || font.ascent) * s),
      StemV: 80,
      [cff ? 'FontFile3' : 'FontFile2']: context.register(fontFile),
    })
    const cidFont = context.obj({
      Type: 'Font',
      Subtype: cff ? 'CIDFontType0' : 'CIDFontType2',
      BaseFont: name,
      CIDSystemInfo: {
        Registry: PDFString.of('Adobe'),
        Ordering: PDFString.of('Identity'),
        Supplement: 0,
      },
      FontDescriptor: context.register(descriptor),
      W: [0, this.widths],
      ...(subset.cidToGid && {
        CIDToGIDMap: context.register(context.flateStream(subset.cidToGid)),
      }),
    })
    context.assign(
      this.reference,
      context.obj({
        Type: 'Font',
        Subtype: 'Type0',
        BaseFont: name,
        Encoding: 'Identity-H',
        DescendantFonts: [context.register(cidFont)],
        ToUnicode: context.register(context.flateStream(toUnicodeCMap(this.texts))),
      }),
    )
  }

  private advance(gid: number): number {
    let width = this.advanceCache.get(gid)
    if (width === undefined) {
      width = Math.round(this.face.font.getGlyph(gid).advanceWidth * this.scale * 1000) / 1000
      this.advanceCache.set(gid, width)
    }
    return width
  }

  private postscriptName(): string {
    const base = (this.face.font.postscriptName ?? 'Font').replace(/[^A-Za-z0-9-]/g, '')
    const query = this.key.split('?')[1]
    return query ? `${base}-${query.replace(/[^A-Za-z0-9]/g, '')}` : base
  }
}

/** Six upper-case letters from a hash of the font key and its CIDs (PDF 32000 §9.6.4). */
function subsetTag(key: string, gids: readonly number[], texts: readonly string[]): string {
  let hash = 0x811c9dc5
  const add = (text: string) => {
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i)
      hash = Math.imul(hash, 0x01000193)
    }
  }
  add(key)
  gids.forEach((gid, cid) => add(`\n${gid}:${texts[cid]}`))
  let value = hash >>> 0
  let tag = ''
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + (value % 26))
    value = Math.floor(value / 26)
  }
  return tag
}
