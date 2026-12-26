import { readFile } from 'node:fs/promises'
import { BUNDLED_FAMILIES, fontFileUrl } from '@certinova/fonts'
import { describe, expect, it } from 'vitest'
import { testShaper } from '../testing/engine.ts'

async function bytes(path: string): Promise<Uint8Array> {
  const file = BUNDLED_FAMILIES.flatMap((family) => family.files).find((f) => f.path === path)
  if (!file) throw new Error(path)
  return new Uint8Array(await readFile(fontFileUrl(file)))
}

const NOTO_DEVA = 'noto-sans-devanagari/noto-sans-devanagari.ttf'

describe('HarfBuzz shaper', () => {
  it('shapes with clusters as offsets into the full text', async () => {
    const shaper = await testShaper()
    const font = shaper.font('t:inter', await bytes('inter/inter.ttf'), { wght: 400 })
    const glyphs = font.shape('xx office', 3, 9, { language: 'en' })
    expect(glyphs[0]?.cluster).toBe(3)
    expect(glyphs.every((glyph) => glyph.cluster >= 3 && glyph.cluster < 9)).toBe(true)
    expect(font.metrics.upem).toBe(2048)
  })

  it('caches instances per face and variation', async () => {
    const shaper = await testShaper()
    const data = await bytes('inter/inter.ttf')
    const a = shaper.font('t:inter', data, { wght: 400 })
    expect(shaper.font('t:inter', data, { wght: 400 })).toBe(a)
    expect(shaper.font('t:inter', data, { wght: 700 })).not.toBe(a)
  })

  it('applies and clamps the wght axis, and ignores axes a face lacks', async () => {
    const shaper = await testShaper()
    const data = await bytes('eb-garamond/eb-garamond.ttf')
    const regular = shaper.font('t:garamond', data, { wght: 100 })
    const bold = shaper.font('t:garamond', data, { wght: 900, ital: 1 })
    expect(regular.variations).toEqual({ wght: 400 })
    expect(bold.variations).toEqual({ wght: 800 })
    const width = (font: typeof regular) =>
      font.shape('Sharma', 0, 6, { language: 'en' }).reduce((sum, g) => sum + g.xAdvance, 0)
    expect(width(bold)).toBeGreaterThan(width(regular))
    const fixed = shaper.font('t:vibes', await bytes('great-vibes/great-vibes-regular.ttf'), {
      wght: 700,
    })
    expect(fixed.variations).toEqual({})
  })

  it('reports glyph coverage and outlines', async () => {
    const shaper = await testShaper()
    const inter = shaper.font('t:inter', await bytes('inter/inter.ttf'), {})
    expect(inter.hasGlyph(0x41)).toBe(true)
    expect(inter.hasGlyph(0x915)).toBe(false)
    const [glyph] = inter.shape('A', 0, 1, { language: 'en' })
    expect(inter.glyphPath(glyph?.id ?? 0)).toMatch(/^M[\d.-]+,[\d.-]+/)
    expect(inter.trueType).toBe(true)
  })

  it('gives Marathi forms for lang mr', async () => {
    const shaper = await testShaper()
    const font = shaper.font('t:noto-deva', await bytes(NOTO_DEVA), { wght: 400 })
    const ids = (language: string) =>
      font.shape('श्री शर्मा', 0, 10, { language }).map((glyph) => glyph.id)
    expect(ids('mr')).not.toEqual(ids('hi'))
  })
})
