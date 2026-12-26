import { createWebFontSource } from '@certinova/fonts'
import { expect, it } from 'vitest'
import { loadHarfBuzzShaper } from '../shaping/harfbuzz.ts'
import { IMAGES, SYSTEM, design, textElement } from '../testing/fixtures.ts'
import { createLayoutEngine } from './engine.ts'

// Same glyphs as Node: shaped in noto-sans-devanagari at wght 400, lang hi.
const EXPECTED = [546, 309, 81, 31, 3, 85, 80, 31, 506]

it('shapes with the wasm and fonts fetched over HTTP', async () => {
  const engine = createLayoutEngine({
    shaper: await loadHarfBuzzShaper(),
    fonts: { bundled: createWebFontSource() },
    assets: IMAGES,
  })
  const element = textElement({
    lang: 'hi',
    style: {
      ...textElement().style,
      font: { family: 'bundled:inter', weight: 400, italic: false },
    },
  })
  const result = await engine.layout({
    design: design([element]),
    row: { name: 'प्रिया शर्मा' },
    system: SYSTEM,
    outlines: true,
  })
  if (!result.ok) throw new Error(result.message)
  const op = result.value.scene.ops[0]
  const ids =
    op?.kind === 'text' ? op.runs.flatMap((run) => run.glyphs.map((glyph) => glyph.id)) : []
  expect(ids).toEqual(EXPECTED)
  expect(result.value.report.fallbacks[0]?.font).toBe('bundled:noto-sans-devanagari')
})
