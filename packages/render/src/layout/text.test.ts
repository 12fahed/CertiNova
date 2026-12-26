import { readFile } from 'node:fs/promises'
import { createNodeFontSource } from '@certinova/fonts/node'
import { describe, expect, it } from 'vitest'
import type { TextElement } from '../design/types.ts'
import { SIZE_STEP } from '../text/fit.ts'
import { HASH_A, design, textElement } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { glyphIds, referenceIds, textRuns } from '../testing/reference.ts'
import { createLayoutEngine, type LayoutEngine } from './engine.ts'

const NAMES = [
  'क्षत्रिय',
  'श्री',
  'प्रिया',
  'कृष्ण',
  'अर्जुन',
  'द्वारका',
  'हिन्दी',
  'ज़ैनब',
  'त्र्यंबक',
  'स्त्री',
  'शर्मा',
  'विद्या',
  'ट्रक',
  'रुपये',
  'दृष्टि',
]
const DEVA_FONTS = [
  'noto-sans-devanagari',
  'noto-serif-devanagari',
  'tiro-devanagari-hindi',
  'mukta',
]

const font = (family: string, weight = 400, italic = false) => ({
  family: `bundled:${family}`,
  weight,
  italic,
})

function named(
  overrides: Partial<TextElement>,
  styleOverrides: Partial<TextElement['style']> = {},
) {
  const base = textElement(overrides)
  return { ...base, style: { ...base.style, ...styleOverrides } }
}

async function layout(element: TextElement, name: string, engine?: LayoutEngine) {
  return layoutOk(engine ?? (await testEngine()), { design: design([element]), row: { name } })
}

describe('text layout: shaping', () => {
  it('matches direct HarfBuzz shaping for the 15 Devanagari names in 4 fonts', async () => {
    const engine = await testEngine()
    for (const family of DEVA_FONTS) {
      for (const name of NAMES) {
        const element = named({ lang: 'hi' }, { font: font(family) })
        const { scene, report } = await layout(element, name, engine)
        expect(glyphIds(scene), `${family} ${name}`).toEqual(
          await referenceIds(family, 400, name, 'hi'),
        )
        expect(report.fallbacks).toEqual([])
      }
    }
  })

  it('matches HarfBuzz per script run for mixed Latin and Devanagari text', async () => {
    const name = 'Priya प्रिया Sharma'
    const element = named({ lang: 'hi' }, { font: font('noto-sans-devanagari', 600) })
    const { scene } = await layout(element, name)
    const expected = [
      ...(await referenceIds('noto-sans-devanagari', 600, 'Priya ', 'hi')),
      ...(await referenceIds('noto-sans-devanagari', 600, 'प्रिया ', 'hi')),
      ...(await referenceIds('noto-sans-devanagari', 600, 'Sharma', 'hi')),
    ]
    expect(glyphIds(scene)).toEqual(expected)
    const [run] = textRuns(scene)
    expect(run?.text).toBe(name)
    expect(run?.clusters.join('')).toBe(name)
    expect(run?.font).toBe('bundled:noto-sans-devanagari/noto-sans-devanagari.ttf?wght=600')
  })

  it('matches HarfBuzz for Latin names in a variable font at weight 600', async () => {
    const element = named({}, { font: font('source-serif-4', 600) })
    const { scene } = await layout(element, 'Ffion Øyvind Ångström')
    expect(glyphIds(scene)).toEqual(
      await referenceIds('source-serif-4', 600, 'Ffion Øyvind Ångström', 'en'),
    )
  })

  it('passes the language: Marathi and Hindi give different glyphs', async () => {
    const engine = await testEngine()
    const name = 'श्री शर्मा'
    const element = (lang: 'hi' | 'mr') => named({ lang }, { font: font('noto-sans-devanagari') })
    const hi = glyphIds((await layout(element('hi'), name, engine)).scene)
    const mr = glyphIds((await layout(element('mr'), name, engine)).scene)
    expect(hi).toEqual(await referenceIds('noto-sans-devanagari', 400, name, 'hi'))
    expect(mr).toEqual(await referenceIds('noto-sans-devanagari', 400, name, 'mr'))
    expect(mr).not.toEqual(hi)
  })

  it('falls back to Noto Sans Devanagari when a Latin font gets Devanagari', async () => {
    const element = named({ lang: 'hi' }, { font: font('inter', 700) })
    const { scene, report } = await layout(element, 'Priya प्रिया शर्मा')
    const runs = textRuns(scene)
    expect(runs.map((run) => [run.font, run.text])).toEqual([
      ['bundled:inter/inter.ttf?wght=700', 'Priya '],
      ['bundled:noto-sans-devanagari/noto-sans-devanagari.ttf?wght=700', 'प्रिया शर्मा'],
    ])
    expect(runs[1]?.glyphs.map((glyph) => glyph.id)).toEqual(
      await referenceIds('noto-sans-devanagari', 700, 'प्रिया शर्मा', 'hi'),
    )
    expect(report.fallbacks).toEqual([
      { elementId: 't1', characters: 'प्रियाशम', font: 'bundled:noto-sans-devanagari' },
    ])
    expect(Object.keys(scene.fonts)).toEqual([
      'bundled:inter/inter.ttf?wght=700',
      'bundled:noto-sans-devanagari/noto-sans-devanagari.ttf?wght=700',
    ])
  })

  it('reports characters no font has', async () => {
    const { report } = await layout(named({}, { font: font('inter') }), 'Priya ☃')
    expect(report.fallbacks).toEqual([{ elementId: 't1', characters: '☃', font: null }])
  })
})

describe('text layout: fitting', () => {
  const long = 'Priyadarshini Venkataraghavan Subramaniam'

  it('shrink keeps one line and picks the largest grid size that fits', async () => {
    const element = named({ fit: 'shrink', width: 300, minSize: 10 }, { size: 40 })
    const { scene, report } = await layout(element, long)
    const [run] = textRuns(scene)
    const size = run?.size ?? 0
    expect(size).toBeLessThan(40)
    expect(size).toBeGreaterThanOrEqual(10)
    expect(Number.isInteger((size - 10) / SIZE_STEP)).toBe(true)
    expect(new Set(run?.glyphs.map((glyph) => glyph.y)).size).toBe(1)
    expect(report.overflows).toEqual([])

    const bigger = named({ fit: 'none', width: 300 }, { size: size + SIZE_STEP })
    expect((await layout(bigger, long)).report.overflows).toHaveLength(1)
    const same = named({ fit: 'none', width: 300 }, { size })
    expect((await layout(same, long)).report.overflows).toEqual([])
  })

  it('shrink reports overflow at the minimum size', async () => {
    const element = named({ fit: 'shrink', width: 100, minSize: 20 }, { size: 40 })
    const { scene, report } = await layout(element, long)
    expect(report.overflows).toEqual([{ elementId: 't1', size: 20 }])
    expect(textRuns(scene)[0]?.size).toBe(20)
  })

  it('none draws at the size and reports overflow only when the text does not fit', async () => {
    expect((await layout(named({ fit: 'none', width: 100 }), long)).report.overflows).toEqual([
      { elementId: 't1', size: 24 },
    ])
    expect((await layout(named({ fit: 'none', width: 600 }), long)).report.overflows).toEqual([])
    const short = named({ fit: 'none', width: 600, height: 20 })
    expect((await layout(short, 'Priya')).report.overflows).toHaveLength(1)
  })

  it('wrap breaks at spaces with lineHeight between baselines', async () => {
    const element = named({ fit: 'wrap', width: 200, height: 200 }, { size: 20, lineHeight: 1.5 })
    const { scene, report } = await layout(element, long)
    const runs = textRuns(scene)
    expect(runs.map((run) => run.text)).toEqual(['Priyadarshini', 'Venkataraghavan', 'Subramaniam'])
    const baselines = runs.map((run) => run.glyphs[0]?.y ?? 0)
    expect(baselines[1]! - baselines[0]!).toBeCloseTo(30, 2)
    expect(baselines[2]! - baselines[1]!).toBeCloseTo(30, 2)
    expect(report.overflows).toEqual([])
  })

  it('wrap reports overflow when lines are taller than the box or exceed maxLines', async () => {
    const tall = named({ fit: 'wrap', width: 200, height: 50 }, { size: 20 })
    expect((await layout(tall, long)).report.overflows).toEqual([{ elementId: 't1', size: 20 }])
    const capped = named({ fit: 'wrap', width: 200, height: 500, maxLines: 2 }, { size: 20 })
    expect((await layout(capped, long)).report.overflows).toHaveLength(1)
  })

  it('wrap splits a word wider than the box at grapheme boundaries', async () => {
    const element = named(
      { fit: 'wrap', width: 60, height: 500, lang: 'hi' },
      { font: font('noto-sans-devanagari'), size: 20 },
    )
    const { scene } = await layout(element, 'त्र्यंबकेश्वरविद्यापीठ')
    const runs = textRuns(scene)
    expect(runs.length).toBeGreaterThan(1)
    expect(runs.map((run) => run.text).join('')).toBe('त्र्यंबकेश्वरविद्यापीठ')
    const segmenter = new Intl.Segmenter('hi', { granularity: 'grapheme' })
    const starts = new Set([...segmenter.segment('त्र्यंबकेश्वरविद्यापीठ')].map((s) => s.index))
    let offset = 0
    for (const run of runs) {
      expect(starts.has(offset)).toBe(true)
      offset += run.text.length
    }
  })

  it('wrap-shrink shrinks until the wrapped text fits maxLines and the box', async () => {
    const element = named(
      { fit: 'wrap-shrink', width: 200, height: 60, maxLines: 2, minSize: 6 },
      { size: 30 },
    )
    const { scene, report } = await layout(element, long)
    const runs = textRuns(scene)
    expect(runs.length).toBeLessThanOrEqual(2)
    expect(runs[0]?.size).toBeLessThan(30)
    expect(report.overflows).toEqual([])
  })

  it('treats line feeds as hard breaks in every mode', async () => {
    const { scene } = await layout(named({ fit: 'shrink', height: 200 }), 'Priya\nSharma')
    expect(textRuns(scene).map((run) => run.text)).toEqual(['Priya', 'Sharma'])
  })
})

describe('text layout: placement and runs', () => {
  it('aligns horizontally inside the box', async () => {
    const engine = await testEngine()
    const x = async (align: TextElement['align']) =>
      textRuns((await layout(named({ align }), 'Priya', engine)).scene)[0]?.glyphs[0]?.x ?? 0
    const left = await x('left')
    const center = await x('center')
    const right = await x('right')
    expect(left).toBe(100)
    expect(right - left).toBeCloseTo(2 * (center - left), 2)
    expect(right).toBeGreaterThan(center)
  })

  it('aligns vertically inside the box', async () => {
    const engine = await testEngine()
    const y = async (valign: TextElement['valign']) =>
      textRuns((await layout(named({ valign, height: 100 }), 'Priya', engine)).scene)[0]?.glyphs[0]
        ?.y ?? 0
    const top = await y('top')
    const middle = await y('middle')
    const bottom = await y('bottom')
    expect(middle - top).toBeCloseTo((100 - 24 * 1.2) / 2, 2)
    expect(bottom - top).toBeCloseTo(100 - 24 * 1.2, 2)
  })

  it('keeps per-run colour and font changes at one size, in order', async () => {
    const element = named({
      runs: [
        { text: 'Awarded to ' },
        { field: 'name', style: { color: '#AA0000', font: { weight: 700 } } },
        { text: ' for ' },
        { field: 'course', style: { font: { family: 'bundled:playfair-display', italic: true } } },
      ],
      width: 700,
    })
    const { scene } = await layoutOk(await testEngine(), {
      design: design([element]),
      row: { name: 'Priya', course: 'Data Science' },
    })
    const runs = textRuns(scene)
    expect(runs.map((run) => [run.text, run.color, run.font])).toEqual([
      ['Awarded to ', '#141413', 'bundled:noto-sans/noto-sans.ttf?wght=400'],
      ['Priya', '#AA0000', 'bundled:noto-sans/noto-sans.ttf?wght=700'],
      [' for ', '#141413', 'bundled:noto-sans/noto-sans.ttf?wght=400'],
      ['Data Science', '#141413', 'bundled:playfair-display/playfair-display-italic.ttf?wght=400'],
    ])
    expect(new Set(runs.map((run) => run.size))).toEqual(new Set([24]))
    const xs = runs.map((run) => run.glyphs[0]?.x ?? 0)
    expect([...xs].sort((a, b) => a - b)).toEqual(xs)
    expect(new Set(runs.flatMap((run) => run.glyphs.map((glyph) => glyph.y))).size).toBe(1)
  })

  it('adds letter spacing between clusters', async () => {
    const engine = await testEngine()
    const lastX = async (letterSpacing: number) => {
      const element = named({}, { letterSpacing })
      return textRuns((await layout(element, 'Priya', engine)).scene)[0]?.glyphs.at(-1)?.x ?? 0
    }
    expect((await lastX(2)) - (await lastX(0))).toBeCloseTo(8, 3)
  })

  it('draws nothing for an empty value', async () => {
    const { scene, report } = await layout(named({}), '')
    expect(scene.ops).toEqual([])
    expect(report.overflows).toEqual([])
  })

  it('rotates around the box centre', async () => {
    const element = named({ rotation: 90, x: 0, y: 0, width: 100, height: 50 })
    const op = (await layout(element, 'Priya')).scene.ops[0]
    expect(op?.transform).toEqual([0, 1, -1, 0, 75, -25])
  })

  it('adds outlines for used glyphs on request', async () => {
    const result = await layoutOk(await testEngine(), {
      design: design([named({})]),
      row: { name: 'Pa' },
      outlines: true,
    })
    const key = textRuns(result.scene)[0]?.font ?? ''
    const ids = Object.keys(result.scene.outlines?.[key] ?? {})
    expect(ids).toHaveLength(2)
    expect(Object.values(result.scene.outlines?.[key] ?? {})[0]).toMatch(/^M/)
  })

  it('is deterministic: the same input gives the same scene JSON', async () => {
    const element = named(
      {
        fit: 'wrap-shrink',
        width: 180,
        height: 80,
        lang: 'mr',
        runs: [{ text: 'श्री ' }, { field: 'name' }],
      },
      { font: font('inter', 500), size: 30, letterSpacing: 0.5 },
    )
    const input = {
      design: design([element]),
      row: { name: 'Priya प्रिया शर्मा Sharma' },
      outlines: true,
    }
    const first = JSON.stringify(await layoutOk(await testEngine(), input))
    const second = JSON.stringify(await layoutOk(await testEngine(), input))
    const fresh = createLayoutEngine({
      shaper: await (await import('../shaping/harfbuzz.ts')).loadHarfBuzzShaper(),
      fonts: { bundled: createNodeFontSource() },
      assets: { imageSize: async () => undefined },
    })
    const third = JSON.stringify(await layoutOk(fresh, input))
    expect(second).toBe(first)
    expect(third).toBe(first)
    const value = await layoutOk(await testEngine(), input)
    expect(structuredClone(value)).toEqual(value)
    expect(JSON.parse(first)).toEqual(value)
  })
})

describe('text layout: fonts', () => {
  it('substitutes unknown bundled families and missing italics, and reports them', async () => {
    const element = named({
      runs: [
        { field: 'name' },
        { text: ' x', style: { font: { family: 'bundled:inter', italic: true } } },
      ],
      style: { ...textElement().style, font: font('no-such-font', 400) },
    })
    const { scene, report } = await layout(element, 'Priya')
    expect(report.substitutions).toEqual([
      {
        elementId: 't1',
        requested: font('no-such-font'),
        used: 'bundled:noto-sans',
        reason: 'unknown-family',
      },
      {
        elementId: 't1',
        requested: font('inter', 400, true),
        used: 'bundled:inter',
        reason: 'italic-unavailable',
      },
    ])
    expect(textRuns(scene).map((run) => run.font)).toEqual([
      'bundled:noto-sans/noto-sans.ttf?wght=400',
      'bundled:inter/inter.ttf?wght=400',
    ])
  })

  it('loads uploaded fonts through the asset loader and checks their format', async () => {
    const inter = new Uint8Array(
      await readFile(new URL('../../../fonts/files/inter/inter.ttf', import.meta.url)),
    )
    const engine = await testEngine(async (sha) => (sha === HASH_A ? inter : new Uint8Array(64)))
    const element = (sha: string) =>
      named({}, { font: { family: `asset:${sha}`, weight: 650, italic: false } })
    const good = await layout(element(HASH_A), 'Priya', engine)
    expect(Object.entries(good.scene.fonts)).toEqual([
      [
        `asset:${HASH_A}?wght=650`,
        {
          source: { kind: 'asset', sha256: HASH_A },
          variations: { wght: 650 },
          unitsPerEm: 2048,
          trueType: true,
        },
      ],
    ])
    expect(glyphIds(good.scene)).toEqual(await referenceIds('inter', 650, 'Priya', 'en'))
    const bad = await layout(element('c'.repeat(64)), 'Priya', engine)
    expect(bad.report.substitutions[0]?.reason).toBe('asset-invalid')
    const none = await layout(element('c'.repeat(64)), 'Priya')
    expect(none.report.substitutions[0]?.reason).toBe('asset-missing')
  })
})
