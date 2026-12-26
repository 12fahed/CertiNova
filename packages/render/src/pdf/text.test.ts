import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { GlyphRun, Scene } from '../scene/types.ts'
import { design } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { textRuns } from '../testing/reference.ts'
import { renderPdf } from './document.ts'
import { EXTRA_GLYPH_TEXT, glyphTexts } from './fonts/glyph-text.ts'
import { pageContent, pdfjsItems, pdfjsText } from './testing/inspect.ts'
import { NAMES, font, testResources, text } from './testing/resources.ts'

async function sceneOf(name: string, family: string, lang: 'en' | 'hi' = 'hi', weight = 400) {
  const { scene } = await layoutOk(await testEngine(), {
    design: design([text({ lang, width: 700 }, { font: font(family, weight) })]),
    row: { name },
  })
  return scene
}

async function pdf(scene: Scene): Promise<Uint8Array> {
  const result = await renderPdf(scene, testResources())
  if (!result.ok) throw new Error(result.message)
  return result.value
}

const DEVA = ['noto-sans-devanagari', 'noto-serif-devanagari', 'mukta', 'tiro-devanagari-hindi']

describe('PDF text extraction (pdf.js)', () => {
  it('gives back the 15 Devanagari names exactly in four fonts', async () => {
    for (const family of DEVA) {
      for (const name of NAMES) {
        const bytes = await pdf(await sceneOf(name, family))
        expect(await pdfjsText(bytes), `${family} ${name}`).toEqual([name])
      }
    }
  })

  it('gives back vowels that Noto draws as two glyphs (ई, ऐ)', async () => {
    for (const name of ['ईशा', 'ऐश्वर्या', 'ई ऐ']) {
      const scene = await sceneOf(name, 'noto-sans-devanagari')
      const run = textRuns(scene)[0]!
      expect(run.glyphs.length).toBeGreaterThan(run.clusters.length)
      expect(await pdfjsText(await pdf(scene)), name).toEqual([name])
    }
  })

  it('gives back mixed Latin and Devanagari, with fallback fonts in one line', async () => {
    const name = 'Priya प्रिया Sharma'
    expect(await pdfjsText(await pdf(await sceneOf(name, 'noto-sans-devanagari')))).toEqual([name])
    // Inter has no Devanagari: the name switches to the fallback font mid-line.
    const mixed = await sceneOf(name, 'inter', 'hi', 600)
    expect(new Set(textRuns(mixed).map((run) => run.font)).size).toBeGreaterThan(1)
    expect(await pdfjsText(await pdf(mixed))).toEqual([name])
  })

  it('keeps kerning and ligatures and still extracts the source text', async () => {
    const scene = await sceneOf('AVA office', 'source-serif-4', 'en')
    const run = textRuns(scene)[0]!
    expect(run.glyphs.length).toBeLessThan([...run.text].length) // the ffi ligature
    const bytes = await pdf(scene)
    expect(await pdfjsText(bytes)).toEqual(['AVA office'])
    const content = pageContent((await PDFDocument.load(bytes)).getPage(0))
    // Kerning pulls V towards A: a positive TJ number before the V.
    expect(content).toMatch(/\[<[0-9A-F]{4}> \d+(\.\d+)? <[0-9A-F]+/)
  })

  it('places each glyph at the scene position', async () => {
    const scene = await sceneOf('AVA office', 'inter', 'en')
    const items = await pdfjsItems(await pdf(scene))
    const run = textRuns(scene)[0]!
    expect(items[0]?.transform[4]).toBeCloseTo(run.glyphs[0]!.x, 2)
    expect(items[0]?.transform[5]).toBeCloseTo(scene.height - run.baseline, 2)
  })

  it('wraps each run in an ActualText span', async () => {
    const bytes = await pdf(await sceneOf('प्रिया', 'mukta'))
    const content = pageContent((await PDFDocument.load(bytes)).getPage(0))
    const hex = [...'प्रिया']
      .map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'))
      .join('')
    expect(content).toContain(`/Span <</ActualText <FEFF${hex}>>> BDC`)
    expect(content).toMatch(/ET\nEMC/)
  })

  it('lifts glyphs with a vertical offset with text rise and resets it', async () => {
    const scene = await sceneOf('xx', 'noto-sans', 'en')
    const run = textRuns(scene)[0]!
    const [first, second] = run.glyphs
    const raised: GlyphRun = { ...run, glyphs: [first!, { ...second!, y: run.baseline - 5 }] }
    const op = scene.ops[0]!
    const bytes = await pdf({ ...scene, ops: [{ ...op, runs: [raised] } as typeof op] })
    const content = pageContent((await PDFDocument.load(bytes)).getPage(0))
    // The raised glyph gets its own TJ between rise changes, with no horizontal adjustment.
    expect(content).toMatch(/\[<[0-9A-F]{4}>\] TJ\n5 Ts\n\[<[0-9A-F]{4}>\] TJ\n0 Ts\nET/)
    expect(await pdfjsText(bytes)).toEqual(['xx'])
  })
})

describe('glyphTexts', () => {
  // `cs[i]` is the cluster of glyph i, in drawing order.
  const run = (clusters: string[], cs: number[]): GlyphRun => ({
    font: 'f',
    size: 10,
    color: '#000000',
    lang: 'hi',
    baseline: 0,
    text: clusters.join(''),
    clusters,
    glyphs: cs.map((c, id) => ({ id, x: 0, y: 0, c })),
  })

  it('spreads a cluster over its glyphs in drawing order so the texts join to the source', () => {
    // कि: the i-matra glyph is drawn first, yet the texts still join to the source.
    const texts = glyphTexts(run(['कि'], [0, 0]))
    expect(texts).toEqual(['क', 'ि'])
    expect(glyphTexts(run(['क्ष', 'त्रि'], [0, 0, 1, 1, 1]))).toEqual(['क', '्ष', 'त', '्', 'रि'])
  })

  it('gives a ligature its whole cluster and extra glyphs a format character', () => {
    expect(glyphTexts(run(['ffi', 'x'], [0, 1]))).toEqual(['ffi', 'x'])
    expect(glyphTexts(run(['ई'], [0, 0]))).toEqual(['ई', EXTRA_GLYPH_TEXT])
    expect(glyphTexts(run(['ab'], [0, 0, 0]))).toEqual(['a', 'b', EXTRA_GLYPH_TEXT])
  })
})
