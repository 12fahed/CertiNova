import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { Scene } from '../scene/types.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { createPdfDocument } from './document.ts'
import { documentFonts, pdfjsText } from './testing/inspect.ts'
import { NAMES, certificate, testResources } from './testing/resources.ts'

const PAGES = 500

describe('PDF performance', () => {
  it(`paints ${PAGES} Devanagari certificates into one PDF in reasonable time`, async () => {
    const engine = await testEngine()
    const design = certificate()
    const names = Array.from(
      { length: PAGES },
      (_, i) => `${NAMES[i % NAMES.length]} ${NAMES[(i * 7) % NAMES.length]}`,
    )
    const layoutStart = performance.now()
    const scenes: Scene[] = []
    for (const name of names) {
      const { scene } = await layoutOk(engine, {
        design,
        row: { name, course: 'Data Science', photo: 'priya.jpg' },
        sample: true,
      })
      scenes.push(scene)
    }
    const layoutMs = performance.now() - layoutStart

    const paintStart = performance.now()
    const builder = await createPdfDocument(testResources())
    for (const scene of scenes) expect((await builder.addPage(scene)).ok).toBe(true)
    const bytes = await builder.save()
    const paintMs = performance.now() - paintStart

    console.info(
      `${PAGES} pages: layout ${layoutMs.toFixed(0)} ms, PDF ${paintMs.toFixed(0)} ms, ` +
        `${(bytes.length / 1024).toFixed(0)} KB`,
    )
    expect(paintMs).toBeLessThan(60_000)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(PAGES)
    expect(documentFonts(doc).size).toBe(3)
    expect(bytes.length / PAGES).toBeLessThan(10_000) // shared subsets and images
    const texts = await pdfjsText(bytes)
    expect(texts[0]?.startsWith(names[0]!)).toBe(true)
    expect(texts[PAGES - 1]?.startsWith(names[PAGES - 1]!)).toBe(true)
  }, 180_000)
})
