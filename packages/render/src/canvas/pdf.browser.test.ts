import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HASH_A } from '../testing/fixtures.ts'
import { createResourceLoaders, type AssetReader } from './loaders.ts'
import { importPdfJs } from './pdfjs.ts'
import { renderToCanvas } from './png.ts'
import { prepareResources, templateKey } from './resources.ts'
import { pixelAt, quadrantBitmap, readPixels, type Pixels } from './testing/pixels.ts'
import { imageOp, scene } from './testing/scenes.ts'
import { SAMPLES, TEMPLATE_HASH, TEXT_BOX, templatePdf, templateScene } from './testing/template.ts'
import type { TemplateWorkerRequest, TemplateWorkerResult } from './testing/template.worker.ts'

let pdf: Uint8Array
let png: Uint8Array

beforeAll(async () => {
  pdf = await templatePdf()
  const canvas = new OffscreenCanvas(40, 40)
  canvas.getContext('2d')!.drawImage(quadrantBitmap(40, 40), 0, 0)
  png = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
})

const assets: AssetReader = async (key) => {
  if (key === TEMPLATE_HASH) return { bytes: pdf, mime: 'application/pdf' }
  if (key === HASH_A) return { bytes: png, mime: 'image/png' }
  return undefined
}

function expectNear(actual: readonly number[], expected: readonly number[], tolerance = 3) {
  expected.forEach((value, i) =>
    expect(Math.abs((actual[i] ?? -999) - value)).toBeLessThanOrEqual(tolerance),
  )
}

function expectTemplate(sample: (x: number, y: number) => readonly number[]) {
  expectNear(sample(...SAMPLES.red), [255, 0, 0, 255])
  expectNear(sample(...SAMPLES.blue), [0, 0, 255, 255])
  expectNear(sample(...SAMPLES.green), [0, 255, 0, 255])
}

function inkIn(pixels: Pixels) {
  let ink = 0
  for (let y = TEXT_BOX.y; y < TEXT_BOX.y + TEXT_BOX.height; y++) {
    for (let x = TEXT_BOX.x; x < TEXT_BOX.x + TEXT_BOX.width; x++) {
      if (pixelAt(pixels, x, y)[0] < 128) ink++
    }
  }
  return ink
}

describe('PDF template background (main thread)', () => {
  let calls = 0
  const loaders = createResourceLoaders({
    asset: assets,
    pdf: {
      load: () => {
        calls++
        return importPdfJs()
      },
    },
  })
  afterAll(() => loaders.dispose())

  it('does not load pdf.js for scenes without a PDF template', async () => {
    const target = scene(
      [
        imageOp(
          HASH_A,
          { x: 0, y: 0, width: 40, height: 40 },
          { x: 0, y: 0, width: 40, height: 40 },
        ),
      ],
      {
        kind: 'image',
        asset: HASH_A,
        src: { x: 0, y: 0, width: 40, height: 40 },
        dest: { x: 100, y: 0, width: 100, height: 100 },
      },
    )
    const resources = await prepareResources(target, loaders, 2)
    expect(resources.missing).toEqual([])
    expect(resources.images.get(HASH_A)).toBeInstanceOf(ImageBitmap)
    expect(calls).toBe(0)
    expect(loaders.pdfLoaded).toBe(false)
  })

  it('rasterises the page into dest, stretched from its crop box', async () => {
    const target = templateScene()
    const resources = await prepareResources(target, loaders, 2)
    expect(calls).toBe(1)
    expect(loaders.pdfLoaded).toBe(true)
    expect('pdfjsWorker' in globalThis).toBe(false)
    expect(resources.missing).toEqual([])
    const raster = resources.templates.get(templateKey(TEMPLATE_HASH, 0)) as ImageBitmap
    expect([raster.width, raster.height]).toEqual([400, 200])
    const pixels = readPixels(renderToCanvas(target, resources, 2))
    expectTemplate((x, y) => pixelAt(pixels, x, y))
    expect(inkIn(pixels)).toBeGreaterThan(500)
  })

  it('stretches a page to a dest of another aspect ratio', async () => {
    const target = scene(
      [],
      {
        kind: 'pdf',
        asset: TEMPLATE_HASH,
        page: 0,
        dest: { x: 0, y: 0, width: 200, height: 150 },
      },
      { width: 200, height: 150 },
    )
    const resources = await prepareResources(target, loaders, 2)
    const raster = resources.templates.get(templateKey(TEMPLATE_HASH, 0)) as ImageBitmap
    expect([raster.width, raster.height]).toEqual([400, 300])
    const pixels = readPixels(renderToCanvas(target, resources, 2))
    // The green band is the top fifth of the page: 60 of 300 px.
    expectNear(pixelAt(pixels, 200, 55), [0, 255, 0, 255])
    expectNear(pixelAt(pixels, 50, 65), [255, 0, 0, 255])
    expectNear(pixelAt(pixels, 300, 65), [0, 0, 255, 255])
  })

  it('caches rasters per page and scale bucket', async () => {
    const first = await prepareResources(templateScene(), loaders, 2)
    const again = await prepareResources(templateScene(), loaders, 1.9)
    const zoomed = await prepareResources(templateScene(), loaders, 2.5)
    const key = templateKey(TEMPLATE_HASH, 0)
    expect(again.templates.get(key)).toBe(first.templates.get(key))
    const raster = zoomed.templates.get(key) as ImageBitmap
    expect(raster).not.toBe(first.templates.get(key))
    expect(raster.width).toBe(566)
    expect(calls).toBe(1)
  })

  it('draws other pages and reports a missing page', async () => {
    const second = await prepareResources(templateScene(1), loaders, 1)
    const pixels = readPixels(renderToCanvas(templateScene(1), second, 1))
    expectNear(pixelAt(pixels, 100, 50), [0, 0, 0, 255])

    const absent = await prepareResources(templateScene(7), loaders, 1)
    expect(absent.missing).toEqual([TEMPLATE_HASH])
    const white = readPixels(renderToCanvas(templateScene(7), absent, 1))
    expectNear(pixelAt(white, 100, 50), [255, 255, 255, 255])
  })

  it('treats unreadable bytes as missing', async () => {
    const broken = createResourceLoaders({
      asset: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'application/pdf' }),
    })
    const resources = await prepareResources(templateScene(), broken, 1)
    expect(resources.missing).toEqual([TEMPLATE_HASH])
    await broken.dispose()
  })
})

describe('PDF template background (Web Worker)', () => {
  function runWorker(request: TemplateWorkerRequest): Promise<TemplateWorkerResult> {
    const worker = new Worker(new URL('./testing/template.worker.ts', import.meta.url), {
      type: 'module',
    })
    return new Promise<TemplateWorkerResult>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent) => {
        // pdf.js messages are not ours.
        if (event.data && 'samples' in event.data) resolve(event.data as TemplateWorkerResult)
      }
      worker.onerror = (event) => reject(new Error(event.message))
      worker.postMessage(request)
    }).finally(() => worker.terminate())
  }

  it('rasterises with an OffscreenCanvas and a nested pdf.js worker', async () => {
    const result = await runWorker({ pdf })
    expect(result.hasDocument).toBe(false)
    expect(result.inlineWorker).toBe(false)
    expect(result.missing).toEqual([])
    expectTemplate((x, y) => {
      const [name] = Object.entries(SAMPLES).find(([, at]) => at[0] === x && at[1] === y)!
      return result.samples[name as keyof typeof SAMPLES]
    })
    // pdf.js draws the non-embedded Helvetica as paths here too.
    expect(result.textInk).toBeGreaterThan(500)
  })

  it('accepts a standardFontDataUrl', async () => {
    const font = new URL('pdfjs-dist/standard_fonts/FoxitSans.pfb', import.meta.url)
    const result = await runWorker({ pdf, standardFontDataUrl: new URL('./', font).href })
    expect(result.textInk).toBeGreaterThan(500)
  })
})
