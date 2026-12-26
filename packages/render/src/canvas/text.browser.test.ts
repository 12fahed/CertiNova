import { createWebFontSource } from '@certinova/fonts'
import { beforeAll, describe, expect, it } from 'vitest'
import type { TextElement } from '../design/types.ts'
import { createLayoutEngine, type LayoutEngine } from '../layout/engine.ts'
import type { Scene } from '../scene/types.ts'
import { loadHarfBuzzShaper } from '../shaping/harfbuzz.ts'
import { IMAGES, SYSTEM, design, textElement } from '../testing/fixtures.ts'
import { GlyphPathCache } from './glyph-cache.ts'
import { paintScene } from './paint.ts'
import { renderToCanvas } from './png.ts'
import { diffPixels, inkBox, readPixels } from './testing/pixels.ts'
import { drawReference } from './testing/reference.ts'
import { NO_RESOURCES } from './testing/scenes.ts'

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
const MIXED = 'Priya प्रिया Sharma'
// Painter and reference both fill outlines at the same positions: Chromium gives identical pixels.
// The threshold only absorbs anti-aliasing from the scene's 0.001 pt rounding.
const SCALE = 2
const PAGE = { width: 420, height: 100 }
const BOX = { x: 20, y: 20, width: 380, height: 60 }

let engine: LayoutEngine

beforeAll(async () => {
  engine = createLayoutEngine({
    shaper: await loadHarfBuzzShaper(),
    fonts: { bundled: createWebFontSource() },
    assets: IMAGES,
  })
})

function element(family: string, lang: TextElement['lang']): TextElement {
  const base = textElement()
  return {
    ...base,
    ...BOX,
    valign: 'middle',
    lang,
    style: { ...base.style, font: { family, weight: 400, italic: false }, size: 32 },
  }
}

async function layout(text: string, el: TextElement): Promise<Scene> {
  const doc = design([el])
  const result = await engine.layout({
    design: { ...doc, page: { ...doc.page, ...PAGE } },
    row: { name: text },
    system: SYSTEM,
    outlines: true,
  })
  if (!result.ok) throw new Error(result.message)
  return result.value.scene
}

async function compare(text: string, family: string, lang: TextElement['lang']) {
  const el = element(family, lang)
  const scene = await layout(text, el)
  const painted = readPixels(renderToCanvas(scene, NO_RESOURCES, SCALE))

  const canvas = new OffscreenCanvas(PAGE.width * SCALE, PAGE.height * SCALE)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2d context')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await drawReference(
    ctx,
    {
      text,
      family: family.replace('bundled:', ''),
      devanagari: 'noto-sans-devanagari',
      lang,
      size: el.style.size,
      color: el.style.color,
      x: el.x,
      y: el.y + (el.height - el.style.lineHeight * el.style.size) / 2,
      lineHeight: el.style.lineHeight,
    },
    SCALE,
  )
  return { painted, diff: diffPixels(painted, readPixels(canvas), 8) }
}

describe('text pixels match harfbuzzjs drawn independently', () => {
  it.each(NAMES)('%s', async (name) => {
    const { painted, diff } = await compare(name, 'bundled:noto-sans-devanagari', 'hi')
    expect(diff.ink).toBeGreaterThan(200)
    expect(diff.over).toBe(0)

    const ink = inkBox(painted)
    expect(ink).not.toBeNull()
    expect(ink!.left).toBeGreaterThanOrEqual(BOX.x * SCALE)
    expect(ink!.top).toBeGreaterThanOrEqual(BOX.y * SCALE)
    expect(ink!.right).toBeLessThanOrEqual((BOX.x + BOX.width) * SCALE)
    expect(ink!.bottom).toBeLessThanOrEqual((BOX.y + BOX.height) * SCALE)
  })

  it('mixes Latin and Devanagari with a fallback font', async () => {
    const { diff } = await compare(MIXED, 'bundled:noto-sans', 'hi')
    expect(diff.ink).toBeGreaterThan(500)
    expect(diff.over).toBe(0)
  })
})

describe('glyph path cache', () => {
  it('builds each glyph once and hits on repaint', async () => {
    const scene = await layout('प्रिया शर्मा', element('bundled:noto-sans-devanagari', 'hi'))
    const unique = new Set(
      scene.ops.flatMap((op) =>
        op.kind === 'text'
          ? op.runs.flatMap((run) => run.glyphs.map((g) => `${run.font}/${g.id}`))
          : [],
      ),
    )
    const total = scene.ops.reduce(
      (sum, op) =>
        sum + (op.kind === 'text' ? op.runs.reduce((n, run) => n + run.glyphs.length, 0) : 0),
      0,
    )
    const glyphs = new GlyphPathCache()
    const ctx = new OffscreenCanvas(PAGE.width, PAGE.height).getContext('2d')!
    paintScene(ctx, scene, NO_RESOURCES, { glyphs })
    expect(glyphs.stats()).toEqual({
      hits: total - unique.size,
      misses: unique.size,
      size: unique.size,
    })
    paintScene(ctx, scene, NO_RESOURCES, { glyphs })
    expect(glyphs.stats().misses).toBe(unique.size)
    expect(glyphs.stats().hits).toBe(2 * total - unique.size)
  })

  it('draws nothing for a scene without outlines', async () => {
    const scene = await layout('प्रिया', element('bundled:noto-sans-devanagari', 'hi'))
    const { outlines: _, ...bare } = scene
    const pixels = readPixels(renderToCanvas(bare, NO_RESOURCES, 1))
    expect(inkBox(pixels)).toBeNull()
  })

  it('paints 2,000 one-line names quickly', async () => {
    const scenes = await Promise.all(
      [...NAMES, MIXED].map((name) => layout(name, element('bundled:noto-sans', 'hi'))),
    )
    const canvas = new OffscreenCanvas(842, 595)
    const ctx = canvas.getContext('2d')!
    const glyphs = new GlyphPathCache()
    const start = performance.now()
    for (let i = 0; i < 2000; i++) {
      paintScene(ctx, scenes[i % scenes.length]!, NO_RESOURCES, { glyphs })
    }
    ctx.getImageData(0, 0, 1, 1)
    const elapsed = performance.now() - start
    console.log(`2,000 name paints: ${elapsed.toFixed(1)} ms`)
    expect(elapsed).toBeLessThan(5000)
  })
})
