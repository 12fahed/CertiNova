import { createWebFontSource } from '@certinova/fonts'
import { extractFromPng } from '@certinova/record/png'
import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import type { QrElement } from '../design/types.ts'
import { createLayoutEngine } from '../layout/engine.ts'
import { rotationAround } from '../layout/geometry.ts'
import { SAMPLE_VERIFY_URL, qrMatrix } from '../layout/qr.ts'
import type { Matrix, Rect } from '../scene/types.ts'
import { loadHarfBuzzShaper } from '../shaping/harfbuzz.ts'
import { IMAGES, SYSTEM, design } from '../testing/fixtures.ts'
import { PNG_SCALES, renderToCanvas, renderToPng } from './png.ts'
import { pngSize, readPixels } from './testing/pixels.ts'
import { NO_RESOURCES, qrOp, scene } from './testing/scenes.ts'

const TEXT = 'https://verify.certinova.example/v/K7QX-2M9D'
// Odd sizes, so module edges fall between device pixels.
const BOX: Rect = { x: 10.3, y: 7.7, width: 101.3, height: 101.3 }
const PAGE = { width: 130, height: 120 }

function decode(scale: number, transform?: Matrix) {
  const op = qrOp(qrMatrix(TEXT), BOX, transform ? { transform } : {})
  const pixels = readPixels(renderToCanvas(scene([op], undefined, PAGE), NO_RESOURCES, scale))
  return { pixels, code: jsQR(pixels.data, pixels.width, pixels.height) }
}

describe('qr codes', () => {
  it.each([1, 2])('decode at %i×', (scale) => {
    expect(decode(scale).code?.data).toBe(TEXT)
  })

  it.each([1, 2])('have only pure dark and light pixels at %i× (no seams)', (scale) => {
    const { pixels } = decode(scale)
    let grey = 0
    for (let i = 0; i < pixels.data.length; i += 4) {
      const r = pixels.data[i]
      if (r !== 0 && r !== 255) grey++
    }
    expect(grey).toBe(0)
  })

  it('decode when rotated a quarter turn or 30°', () => {
    expect(decode(2, rotationAround(BOX, 90)).code?.data).toBe(TEXT)
    expect(decode(2, rotationAround(BOX, 30)).code?.data).toBe(TEXT)
  })

  it('decode from a laid-out verify element', async () => {
    const engine = createLayoutEngine({
      shaper: await loadHarfBuzzShaper(),
      fonts: { bundled: createWebFontSource() },
      assets: IMAGES,
    })
    const element: QrElement = {
      id: 'q1',
      name: 'QR',
      type: 'qr',
      // The sample URL needs 61 modules plus the quiet zone: 2.3 pt each at 160 pt. jsQR cannot
      // read modules that small at 1× (uneven 2–3 px), so this checks the export scales.
      x: 600,
      y: 400,
      width: 160,
      height: 160,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      kind: 'verify',
      dark: '#141413',
      light: '#FFFFFF',
    }
    const result = await engine.layout({
      design: design([element]),
      row: {},
      system: SYSTEM,
      sample: true,
    })
    if (!result.ok) throw new Error(result.message)
    for (const scale of [2, PNG_SCALES.print]) {
      const pixels = readPixels(renderToCanvas(result.value.scene, NO_RESOURCES, scale))
      expect(jsQR(pixels.data, pixels.width, pixels.height)?.data).toBe(SAMPLE_VERIFY_URL)
    }
  })
})

describe('renderToPng', () => {
  const target = scene([qrOp(qrMatrix(TEXT), BOX)], undefined, PAGE)

  it('sizes the PNG by scale', async () => {
    expect(pngSize(await renderToPng(target, NO_RESOURCES))).toEqual({ width: 130, height: 120 })
    expect(pngSize(await renderToPng(target, NO_RESOURCES, PNG_SCALES.retina))).toEqual({
      width: 260,
      height: 240,
    })
    expect(pngSize(await renderToPng(target, NO_RESOURCES, PNG_SCALES.print))).toEqual({
      width: 542,
      height: 500,
    })
  })

  it('attaches the record URL in an iTXt chunk', async () => {
    const url = 'https://verify.example/#K7QX.payload'
    const png = await renderToPng(target, NO_RESOURCES, 1, { recordUrl: url })
    expect(extractFromPng(png)).toEqual({ ok: true, value: url })
    const bitmap = await createImageBitmap(new Blob([png as Uint8Array<ArrayBuffer>]))
    expect([bitmap.width, bitmap.height]).toEqual([130, 120])
  })
})
