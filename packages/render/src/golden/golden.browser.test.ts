import jsQR from 'jsqr'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { comparePixels, type Comparison, type Pixels } from '../canvas/testing/pixels.ts'
import type { LayoutEngine } from '../layout/engine.ts'
import { SAMPLE_VERIFY_URL } from '../layout/qr.ts'
import type { LayoutResult, QrOp, Scene, TextOp } from '../scene/types.ts'
import { SYSTEM } from '../testing/fixtures.ts'
import { goldenAssets, type GoldenAssets } from './assets.ts'
import { OUTPUT_DIR, readBaseline, writeBaseline, writeOutput, writeReport } from './files.ts'
import { FIXTURES, type GoldenFixture } from './fixtures.ts'
import { dropOp, editGlyph, swapGlyph } from './perturb.ts'
import {
  SCALE,
  goldenEngine,
  layoutFixture,
  paintCanvas,
  paintPdf,
  rasterisePdf,
} from './render.ts'

/**
 * A pixel passes when every channel is within 32 of the range that channel spans in the 3 × 3
 * block around it in the other image. Canvas and pdf.js renders of every fixture measure 0
 * failing pixels; a 1 pt glyph shift, a wrong glyph or a missing element gives at least 35.
 */
const TOLERANCE = { threshold: 32, radius: 1 }
const MAX_MISMATCHED = 10

const update = inject('updateGolden')
const report: string[] = []
let assets: GoldenAssets
let engine: LayoutEngine
const layouts = new Map<string, Promise<LayoutResult>>()
const canvases = new Map<string, Promise<Pixels>>()

beforeAll(async () => {
  assets = await goldenAssets()
  engine = await goldenEngine(assets)
})

afterAll(async () => {
  console.log(report.join('\n'))
  await writeReport(report)
})

function layoutOf(fixture: GoldenFixture): Promise<LayoutResult> {
  let layout = layouts.get(fixture.name)
  if (!layout) {
    layout = layoutFixture(engine, fixture)
    layouts.set(fixture.name, layout)
  }
  return layout
}

async function sceneOf(fixture: GoldenFixture): Promise<Scene> {
  return (await layoutOf(fixture)).scene
}

const fixture = (name: string) => FIXTURES.find((entry) => entry.name === name)!

function canvasOf(fixture: GoldenFixture): Promise<Pixels> {
  let pixels = canvases.get(fixture.name)
  if (!pixels) {
    pixels = sceneOf(fixture).then((scene) => paintCanvas(scene, assets))
    canvases.set(fixture.name, pixels)
  }
  return pixels
}

async function pdfPixels(scene: Scene): Promise<Pixels> {
  return rasterisePdf(await paintPdf(scene, assets))
}

function compare(a: Pixels, b: Pixels): Comparison {
  expect([b.width, b.height]).toEqual([a.width, a.height])
  return comparePixels(a, b, TOLERANCE)
}

function summary(label: string, result: Comparison): string {
  const percent = (result.fraction * 100).toFixed(3)
  return `${label}: ${result.mismatched} of ${result.ink} ink px fail (${percent}%), max channel diff ${result.max}`
}

describe.each(FIXTURES)('$name', (fixture) => {
  it('canvas and PDF (pdf.js) render the same page', async () => {
    const scene = await sceneOf(fixture)
    const canvas = await canvasOf(fixture)
    const pdf = await pdfPixels(scene)
    const result = compare(canvas, pdf)
    report.push(summary(`${fixture.name} canvas vs PDF`, result))
    if (result.mismatched > MAX_MISMATCHED) {
      await writeOutput(`${fixture.name}.canvas`, canvas)
      await writeOutput(`${fixture.name}.pdf`, pdf)
      await writeOutput(`${fixture.name}.canvas-vs-pdf`, result.diff)
    }
    expect(result.ink).toBeGreaterThan(1000)
    expect(result.mismatched, `see ${OUTPUT_DIR}/${fixture.name}.*`).toBeLessThanOrEqual(
      MAX_MISMATCHED,
    )
  })

  it(update ? 'updates the baseline' : 'matches the baseline', async () => {
    const canvas = await canvasOf(fixture)
    if (update) {
      await writeBaseline(fixture.name, canvas)
      return
    }
    const baseline = await readBaseline(fixture.name)
    if (!baseline) {
      throw new Error(`no baseline for ${fixture.name}; run pnpm test:golden:update`)
    }
    const result = compare(canvas, baseline)
    report.push(summary(`${fixture.name} canvas vs baseline`, result))
    if (result.mismatched > MAX_MISMATCHED) {
      await writeOutput(`${fixture.name}.actual`, canvas)
      await writeOutput(`${fixture.name}.expected`, baseline)
      await writeOutput(`${fixture.name}.diff`, result.diff)
    }
    expect(result.mismatched, `see ${OUTPUT_DIR}/${fixture.name}.*`).toBeLessThanOrEqual(
      MAX_MISMATCHED,
    )
  })
})

describe('fixtures exercise what they are named for', () => {
  const runs = async (name: string) =>
    (await sceneOf(fixture(name))).ops.flatMap((op) => (op.kind === 'text' ? op.runs : []))

  it('shrinks the long Latin name to fit', async () => {
    const { scene, report } = await layoutOf(fixture('latin-serif-shrink'))
    expect(report.overflows).toEqual([])
    expect((scene.ops[0] as TextOp).runs[0]!.size).toBeLessThan(40)
  })

  it('falls back to Noto Sans Devanagari inside Inter', async () => {
    const { report } = await layoutOf(fixture('mixed-fallback'))
    expect(report.fallbacks).toEqual([
      { elementId: 't1', characters: 'प्रिया', font: 'bundled:noto-sans-devanagari' },
    ])
  })

  it('wraps with a colour and weight change inside the line', async () => {
    const found = await runs('wrap-mixed-runs')
    expect(new Set(found.map((run) => run.baseline)).size).toBeGreaterThanOrEqual(3)
    expect(new Set(found.map((run) => `${run.font} ${run.color}`)).size).toBeGreaterThanOrEqual(4)
  })

  it('shapes Marathi as Marathi', async () => {
    expect((await runs('marathi')).every((run) => run.lang === 'mr')).toBe(true)
  })

  it('uses the font each Devanagari fixture names', async () => {
    for (const [name, path] of [
      ['deva-noto-sans', 'noto-sans-devanagari'],
      ['deva-tiro', 'tiro-devanagari-hindi'],
      ['deva-mukta-bold', 'mukta-bold'],
    ]) {
      const fonts = new Set((await runs(name!)).map((run) => run.font))
      expect([...fonts].every((key) => key.includes(path!))).toBe(true)
    }
  })
})

describe('the comparison catches real differences', () => {
  const defects: [string, string, (scene: Scene) => Scene][] = [
    [
      'a glyph 1 pt right',
      'latin-serif-shrink',
      (s) => editGlyph(s, (g) => ({ ...g, x: g.x + 1 })),
    ],
    ['a glyph 1 pt down', 'latin-serif-shrink', (s) => editGlyph(s, (g) => ({ ...g, y: g.y + 1 }))],
    ['a wrong glyph', 'latin-serif-shrink', swapGlyph],
    [
      'a Devanagari glyph 1 pt right',
      'deva-tiro',
      (s) => editGlyph(s, (g) => ({ ...g, x: g.x + 1 })),
    ],
    ['a wrong Devanagari glyph', 'deva-tiro', swapGlyph],
    [
      'a glyph 1 pt right on a template',
      'pdf-template-rotate-90',
      (s) => editGlyph(s, (g) => ({ ...g, x: g.x + 1 })),
    ],
    ['a missing photo', 'images-and-photo', (s) => dropOp(s, 'photo')],
    ['a missing half-transparent image', 'rotation-opacity', (s) => dropOp(s, 'logo')],
    ['a missing QR code', 'qr-codes', (s) => dropOp(s, 'plain')],
  ]

  it.each(defects)('%s (%s)', async (label, name, defect) => {
    const target = fixture(name)
    const broken = defect(await sceneOf(target))
    const canvas = await canvasOf(target)
    const pdf = compare(canvas, await pdfPixels(broken))
    const baseline = compare(canvas, await paintCanvas(broken, assets))
    report.push(
      `${name} with ${label}: ${pdf.mismatched} px fail against PDF, ${baseline.mismatched} against canvas`,
    )
    expect(pdf.mismatched).toBeGreaterThan(MAX_MISMATCHED)
    expect(baseline.mismatched).toBeGreaterThan(MAX_MISMATCHED)
  })
})

describe('QR codes decode from both renders', () => {
  const target = fixture('qr-codes')

  function decode(pixels: Pixels, op: QrOp): string | undefined {
    const x = Math.round(op.box.x * SCALE)
    const y = Math.round(op.box.y * SCALE)
    const size = Math.round(op.box.width * SCALE)
    const crop = new Uint8ClampedArray(size * size * 4)
    for (let row = 0; row < size; row++) {
      const from = ((y + row) * pixels.width + x) * 4
      crop.set(pixels.data.subarray(from, from + size * 4), row * size * 4)
    }
    return jsQR(crop, size, size)?.data
  }

  it.each([
    ['qr', SAMPLE_VERIFY_URL],
    ['plain', `CN-${SYSTEM.shortId}`],
  ])('%s', async (id, expected) => {
    const scene = await sceneOf(target)
    const op = scene.ops.find((entry) => entry.id === id) as QrOp
    expect(decode(await canvasOf(target), op)).toBe(expected)
    expect(decode(await pdfPixels(scene), op)).toBe(expected)
  })
})
