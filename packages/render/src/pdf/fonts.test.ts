import { create, type Font } from 'fontkit/core'
import type { PDFNumber, PDFRawStream } from 'pdf-lib'
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { RenderErrorCode } from '../errors.ts'
import type { GlyphRun, Scene, TextOp } from '../scene/types.ts'
import { design } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { textRuns } from '../testing/reference.ts'
import { renderPdf } from './document.ts'
import './fonts/load-font.ts' // registers fontkit's TTF/OTF format
import { documentFonts, pdfjsText, streamBytes, type FontObjects } from './testing/inspect.ts'
import {
  FontAssets,
  cff2Directory,
  font,
  otfFixture,
  sourceSerifOtf,
  testResources,
  text,
} from './testing/resources.ts'

async function sceneOf(name: string, family: string, weight = 400, assets?: FontAssets) {
  const { scene } = await layoutOk(await testEngine(assets?.load), {
    design: design([text({ lang: 'hi', width: 700 }, { font: font(family, weight) })]),
    row: { name },
  })
  return scene
}

async function embed(scene: Scene, assets?: FontAssets) {
  const result = await renderPdf(scene, testResources({}, assets?.load))
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  const doc = await PDFDocument.load(result.value)
  return { bytes: result.value, doc, fonts: [...documentFonts(doc).values()] }
}

function widths(fontObjects: FontObjects): number[] {
  const w = fontObjects.cidFont.lookup(PDFName.of('W'), PDFArray)
  return w
    .lookup(1, PDFArray)
    .asArray()
    .map((value) => (value as PDFNumber).asNumber())
}

function subsetFont(doc: PDFDocument, fontObjects: FontObjects): Font {
  return create(streamBytes(doc, fontObjects.fontFile)) as Font
}

/** A second run that draws glyphs of the first run under different text. */
function withRetextedRun(scene: Scene, text: string): Scene {
  const op = scene.ops[0] as TextOp
  const run = op.runs[0]!
  const copy: GlyphRun = {
    ...run,
    baseline: run.baseline + 60,
    text,
    clusters: [text],
    glyphs: [{ ...run.glyphs[0]!, y: run.baseline + 60, c: 0 }],
  }
  return { ...scene, ops: [{ ...op, runs: [run, copy] }] }
}

describe('PDF fonts', () => {
  it('embeds a subset with only the glyphs used', async () => {
    const scene = await sceneOf('प्रिया', 'noto-sans-devanagari')
    const used = new Set(textRuns(scene).flatMap((run) => run.glyphs.map((glyph) => glyph.id)))
    const { doc, fonts } = await embed(scene)
    expect(fonts).toHaveLength(1)
    const [objects] = fonts as [FontObjects]
    const file = streamBytes(doc, objects.fontFile)
    expect(file.length).toBeLessThan(5_000) // the full font is 642 KB
    expect(subsetFont(doc, objects).numGlyphs).toBe(used.size + 1) // plus .notdef
    expect(widths(objects)).toHaveLength(used.size + 1)
    const cidToGid = objects.cidFont.get(PDFName.of('CIDToGIDMap'))
    expect(streamBytes(doc, cidToGid)).toHaveLength((used.size + 1) * 2)
    expect(objects.cidFont.get(PDFName.of('Subtype'))).toBe(PDFName.of('CIDFontType2'))
    expect(objects.type0.get(PDFName.of('Encoding'))).toBe(PDFName.of('Identity-H'))
    expect(objects.type0.get(PDFName.of('BaseFont'))?.toString()).toMatch(
      /^\/[A-Z]{6}\+NotoSansDevanagari-Regular-wght400$/,
    )
  })

  it('embeds the variable-font instance the scene names', async () => {
    const regular = await embed(await sceneOf('Priya Sharma', 'inter', 400))
    const boldScene = await sceneOf('Priya Sharma', 'inter', 800)
    const bold = await embed(boldScene)
    const w400 = widths(regular.fonts[0]!)
    const w800 = widths(bold.fonts[0]!)
    expect(w800).toHaveLength(w400.length)
    // Every letter is wider; only the space keeps its width.
    expect(w800.filter((w, i) => w > w400[i]!)).toHaveLength(w400.length - 2)
    // W agrees with HarfBuzz's advances for the instance (pairs without kerning).
    const run = textRuns(boldScene)[0]!
    const cids = new Map<number, number>()
    for (const glyph of run.glyphs) if (!cids.has(glyph.id)) cids.set(glyph.id, cids.size + 1)
    const matches = run.glyphs.slice(0, -1).filter((glyph, i) => {
      const advance = run.glyphs[i + 1]!.x - glyph.x
      return Math.abs(advance - (w800[cids.get(glyph.id)!]! * run.size) / 1000) < 0.002
    })
    expect(matches.length).toBeGreaterThanOrEqual(8) // ri, ya and rm are kerned
    // The outlines are the bold instance too, not just the widths.
    const r = subsetFont(regular.doc, regular.fonts[0]!).getGlyph(1).bbox
    const b = subsetFont(bold.doc, bold.fonts[0]!).getGlyph(1).bbox
    expect(b.width).toBeGreaterThan(r.width)
    expect(await pdfjsText(bold.bytes)).toEqual(['Priya Sharma'])
  })

  it('maps one glyph to different text in different clusters', async () => {
    const scene = withRetextedRun(await sceneOf('Ab', 'noto-sans'), 'Z')
    const { bytes, fonts } = await embed(scene)
    expect(widths(fonts[0]!)).toHaveLength(4) // .notdef, A, b, A-as-Z
    expect(await pdfjsText(bytes)).toEqual(['AbZ'])
  })

  it('fails with font_missing when the caller has no bytes for a font', async () => {
    const assets = new FontAssets()
    const sha = assets.add(await testResourcesFontBytes('inter/inter.ttf'))
    const scene = await sceneOf('Priya', `asset:${sha}`, 400, assets)
    expect(Object.keys(scene.fonts)).toEqual([`asset:${sha}?wght=400`])
    expect(await renderPdf(scene, testResources())).toMatchObject({
      ok: false,
      code: RenderErrorCode.FontMissing,
    })
    const { bytes } = await embed(scene, assets)
    expect(await pdfjsText(bytes)).toEqual(['Priya'])
  })

  const otf = sourceSerifOtf()
  it('embeds CFF (OTF) fonts as CIDFontType0 with FontFile3', async () => {
    const assets = new FontAssets()
    const sha = assets.add(otf)
    const scene = await sceneOf('AVA office, Priya Sharma', `asset:${sha}`, 400, assets)
    expect(Object.values(scene.fonts)[0]?.trueType).toBe(false)
    const { doc, bytes, fonts } = await embed(scene, assets)
    const [objects] = fonts as [FontObjects]
    expect(objects.cidFont.get(PDFName.of('Subtype'))).toBe(PDFName.of('CIDFontType0'))
    expect(objects.cidFont.get(PDFName.of('CIDToGIDMap'))).toBeUndefined()
    expect(objects.descriptor.get(PDFName.of('FontFile3'))).toBeDefined()
    expect((objects.fontFile as PDFRawStream).dict.get(PDFName.of('Subtype'))).toBe(
      PDFName.of('CIDFontType0C'),
    )
    expect(streamBytes(doc, objects.fontFile).length).toBeLessThan(10_000) // the OTF is 241 KB
    expect(await pdfjsText(bytes)).toEqual(['AVA office, Priya Sharma'])
  })

  it('keeps per-cluster text for a CFF glyph used twice', async () => {
    const assets = new FontAssets()
    const sha = assets.add(otf)
    const scene = withRetextedRun(await sceneOf('Ab', `asset:${sha}`, 400, assets), 'Z')
    const { bytes } = await embed(scene, assets)
    expect(await pdfjsText(bytes)).toEqual(['AbZ'])
  })

  it('refuses CFF2 fonts with font_format_unsupported', async () => {
    await expectCff2Refused(cff2Directory(otf))
  })

  const variable = otfFixture('SourceSerif4Variable-Roman.otf')
  it.skipIf(!variable)('refuses a real CFF2 variable font', async () => {
    await expectCff2Refused(variable!)
  })
})

async function expectCff2Refused(bytes: Uint8Array) {
  const assets = new FontAssets()
  const sha = assets.add(bytes)
  const scene = await sceneOf('Priya', `asset:${sha}`, 600, assets)
  expect(Object.values(scene.fonts)[0]?.trueType).toBe(false)
  expect(await renderPdf(scene, testResources({}, assets.load))).toMatchObject({
    ok: false,
    code: RenderErrorCode.FontFormatUnsupported,
    message: expect.stringContaining('CFF2'),
  })
}

async function testResourcesFontBytes(path: string): Promise<Uint8Array> {
  const { readFontFile } = await import('@certinova/fonts/node')
  const { BUNDLED_FAMILIES } = await import('@certinova/fonts')
  const file = BUNDLED_FAMILIES.flatMap((family) => family.files).find((f) => f.path === path)!
  return readFontFile(file)
}
