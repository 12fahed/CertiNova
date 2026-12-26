import { createWebFontSource } from '@certinova/fonts'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import { createResourceLoaders } from '../canvas/loaders.ts'
import { defaultPdfWorkerSrc } from '../canvas/pdfjs.ts'
import { renderToCanvas } from '../canvas/png.ts'
import { prepareResources } from '../canvas/resources.ts'
import { readPixels, type Pixels } from '../canvas/testing/pixels.ts'
import { parseDesign } from '../design/parse.ts'
import { createLayoutEngine, type LayoutEngine } from '../layout/engine.ts'
import { renderPdf } from '../pdf/document.ts'
import type { LayoutResult, Scene } from '../scene/types.ts'
import { loadHarfBuzzShaper } from '../shaping/harfbuzz.ts'
import { SYSTEM } from '../testing/fixtures.ts'
import { PHOTO, PHOTO_FILE, type GoldenAssets } from './assets.ts'
import type { GoldenFixture } from './fixtures.ts'

/** Device pixels per pt for every golden render. */
export const SCALE = 2

export async function goldenEngine(assets: GoldenAssets): Promise<LayoutEngine> {
  return createLayoutEngine({
    shaper: await loadHarfBuzzShaper(),
    fonts: { bundled: createWebFontSource() },
    assets: {
      async imageSize(sha256) {
        const asset = assets.get(sha256)
        return asset?.width ? { width: asset.width, height: asset.height ?? 0 } : undefined
      },
      async photo(value) {
        const asset = assets.get(PHOTO)
        return value === PHOTO_FILE && asset?.width
          ? { asset: PHOTO, width: asset.width, height: asset.height ?? 0 }
          : undefined
      },
    },
  })
}

export async function layoutFixture(
  engine: LayoutEngine,
  fixture: GoldenFixture,
): Promise<LayoutResult> {
  const parsed = parseDesign(JSON.parse(JSON.stringify(fixture.design)))
  if (!parsed.ok) throw new Error(`${fixture.name}: ${parsed.code} at ${parsed.path}`)
  const result = await engine.layout({
    design: parsed.value,
    row: fixture.row,
    system: SYSTEM,
    sample: true,
    outlines: true,
  })
  if (!result.ok) throw new Error(`${fixture.name}: ${result.code}: ${result.message}`)
  return result.value
}

/** The canvas painter's output, as the studio preview and PNG export draw it. */
export async function paintCanvas(scene: Scene, assets: GoldenAssets): Promise<Pixels> {
  const loaders = createResourceLoaders({ asset: async (key) => assets.get(key) })
  try {
    const resources = await prepareResources(scene, loaders, SCALE)
    if (resources.missing.length > 0) throw new Error(`missing ${resources.missing.join(', ')}`)
    return readPixels(renderToCanvas(scene, resources, SCALE))
  } finally {
    await loaders.dispose()
  }
}

export async function paintPdf(scene: Scene, assets: GoldenAssets): Promise<Uint8Array> {
  const result = await renderPdf(scene, {
    fonts: { bundled: createWebFontSource() },
    assets: async (key) => assets.get(key),
  })
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  return result.value
}

/**
 * Page 1 of a PDF rasterised by pdf.js at `SCALE`. Glyphs are filled as paths
 * (`disableFontFace`), as the canvas painter does, so the comparison measures geometry rather
 * than the browser's font rasteriser.
 */
export async function rasterisePdf(bytes: Uint8Array): Promise<Pixels> {
  GlobalWorkerOptions.workerSrc ||= String(defaultPdfWorkerSrc())
  const task = getDocument({ data: bytes.slice(), disableFontFace: true, verbosity: 0 })
  try {
    const page = await (await task.promise).getPage(1)
    const viewport = page.getViewport({ scale: SCALE })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport, intent: 'print' }).promise
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('no 2d context')
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { width: canvas.width, height: canvas.height, data }
  } finally {
    await task.destroy()
  }
}
