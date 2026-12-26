import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Rect } from '../scene/types.ts'
import { GenerationalCache, forgetOnFailure } from './cache.ts'
import {
  NoFilterFactory,
  OffscreenCanvasFactory,
  defaultPdfWorkerSrc,
  hasDom,
  importPdfJs,
  type PdfJs,
  type PdfJsLoader,
} from './pdfjs.ts'
import type { PdfBackground } from './resources.ts'

/** About 16.7 megapixels, the largest canvas iOS Safari allows. */
export const MAX_TEMPLATE_PIXELS = 4096 * 4096

export interface PdfRasterOptions {
  /** Loads pdfjs-dist. Default: `import('pdfjs-dist')` on first use. */
  readonly load?: PdfJsLoader
  /**
   * Script for pdf.js's own worker. Sets `GlobalWorkerOptions.workerSrc`. Default, when that is
   * not set yet: `pdfjs-dist/build/pdf.worker.min.mjs` resolved by the bundler.
   */
  readonly workerSrc?: string | URL
  /** A Worker already running pdf.js's worker script. Takes precedence over `workerSrc`. */
  readonly workerPort?: Worker
  /** Folder URLs (with trailing slash) for non-embedded fonts, CMaps, wasm decoders, ICC profiles. */
  readonly standardFontDataUrl?: string | URL
  readonly cMapUrl?: string | URL
  readonly wasmUrl?: string | URL
  readonly iccUrl?: string | URL
  /** Largest raster in pixels. Default `MAX_TEMPLATE_PIXELS`. */
  readonly maxPixels?: number
}

export type PdfBytesReader = () => Promise<Uint8Array | undefined>

export interface PdfRasterizer {
  /** The page drawn into `background.dest` at about `scale` device px per pt, or undefined. */
  rasterize(
    background: PdfBackground,
    scale: number,
    read: PdfBytesReader,
  ): Promise<ImageBitmap | undefined>
  /** True once pdf.js has been imported. */
  readonly loaded: boolean
  /** Destroys open documents and the pdf.js worker. */
  dispose(): Promise<void>
}

const MIN_BUCKET = 0.25
const WORKER_READY_TIMEOUT_MS = 10_000

/** The smallest power of √2 at or above `scale`, so zooming re-rasterises in coarse steps. */
export function scaleBucket(scale: number): number {
  if (!(scale > MIN_BUCKET)) return MIN_BUCKET
  const bucket = 2 ** (Math.ceil(Math.log2(scale) * 2 - 1e-9) / 2)
  return Math.round(bucket * 1e6) / 1e6
}

export function rasterSize(dest: Rect, bucket: number, maxPixels: number) {
  let width = Math.max(1, Math.round(dest.width * bucket))
  let height = Math.max(1, Math.round(dest.height * bucket))
  if (width * height > maxPixels) {
    const factor = Math.sqrt(maxPixels / (width * height))
    width = Math.max(1, Math.floor(width * factor))
    height = Math.max(1, Math.floor(height * factor))
  }
  return { width, height }
}

type DocumentInitParameters = NonNullable<Parameters<PdfJs['getDocument']>[0]>

interface Session {
  readonly pdfjs: PdfJs
  readonly worker: InstanceType<PdfJs['PDFWorker']>
  /** A Worker this rasteriser started and must terminate. */
  readonly owned: Worker | undefined
}

export function createPdfRasterizer(options: PdfRasterOptions = {}): PdfRasterizer {
  const maxPixels = options.maxPixels ?? MAX_TEMPLATE_PIXELS
  let session: Promise<Session> | undefined
  let loaded = false
  const docs = new GenerationalCache<string, Promise<PDFDocumentProxy | undefined>>(4, (doc) => {
    void doc.then((proxy) => proxy?.loadingTask.destroy()).catch(() => undefined)
  })
  const rasters = new GenerationalCache<string, Promise<ImageBitmap | undefined>>(8)

  function start(): Promise<Session> {
    session ??= (async () => {
      const pdfjs = await (options.load ?? importPdfJs)()
      loaded = true
      return { pdfjs, ...(await createWorker(pdfjs, options)) }
    })().catch((error: unknown) => {
      session = undefined
      throw error
    })
    return session
  }

  function documentFor(asset: string, read: PdfBytesReader) {
    let doc = docs.get(asset)
    if (!doc) {
      doc = (async () => {
        const bytes = await read()
        if (!bytes) return undefined
        const { pdfjs, worker } = await start()
        return pdfjs.getDocument(documentParams(pdfjs, options, worker, bytes)).promise
      })()
      docs.set(asset, doc)
      forgetOnFailure(docs, asset, doc)
    }
    return doc
  }

  return {
    get loaded() {
      return loaded
    },
    rasterize(background, scale, read) {
      const bucket = scaleBucket(scale)
      const { width, height } = rasterSize(background.dest, bucket, maxPixels)
      const key = `${background.asset}#${background.page}@${width}x${height}`
      let raster = rasters.get(key)
      if (!raster) {
        raster = (async () => {
          const doc = await documentFor(background.asset, read)
          if (!doc || background.page < 0 || background.page >= doc.numPages) return undefined
          const { pdfjs } = await start()
          return renderPage(pdfjs, doc, background.page, width, height)
        })()
        rasters.set(key, raster)
        forgetOnFailure(rasters, key, raster)
      }
      return raster.catch(() => undefined)
    },
    async dispose() {
      const bitmaps = rasters.values()
      rasters.clear()
      docs.clear()
      for (const bitmap of await Promise.allSettled(bitmaps)) {
        if (bitmap.status === 'fulfilled') bitmap.value?.close()
      }
      const current = session
      session = undefined
      const ended = await current?.catch(() => undefined)
      ended?.worker.destroy()
      ended?.owned?.terminate()
    },
  }
}

async function createWorker(
  pdfjs: PdfJs,
  options: PdfRasterOptions,
): Promise<Pick<Session, 'worker' | 'owned'>> {
  const { PDFWorker, GlobalWorkerOptions } = pdfjs
  if (options.workerPort) {
    return { worker: PDFWorker.create({ port: options.workerPort }), owned: undefined }
  }
  if (options.workerSrc !== undefined || !GlobalWorkerOptions.workerSrc) {
    GlobalWorkerOptions.workerSrc = String(options.workerSrc ?? defaultPdfWorkerSrc())
  }
  // pdf.js checks the worker URL against `window.location`, so in a Web Worker its own spawn
  // fails and it parses on the calling thread. Start the nested worker here instead.
  if (typeof window === 'undefined') {
    const owned = await startWorker(GlobalWorkerOptions.workerSrc)
    if (owned) return { worker: PDFWorker.create({ port: owned }), owned }
  }
  return { worker: PDFWorker.create({}), owned: undefined }
}

/** Resolves with the worker once pdf.js's worker script reports ready, else undefined. */
function startWorker(src: string): Promise<Worker | undefined> {
  return new Promise((resolve) => {
    let worker: Worker
    try {
      worker = new Worker(src, { type: 'module' })
    } catch {
      resolve(undefined)
      return
    }
    const timer = setTimeout(() => finish(false), WORKER_READY_TIMEOUT_MS)
    const finish = (ready: boolean) => {
      clearTimeout(timer)
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      if (!ready) worker.terminate()
      resolve(ready ? worker : undefined)
    }
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { action?: unknown } | null)?.action === 'ready') finish(true)
    }
    const onError = () => finish(false)
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
  })
}

function documentParams(
  pdfjs: PdfJs,
  options: PdfRasterOptions,
  worker: Session['worker'],
  bytes: Uint8Array,
): DocumentInitParameters {
  const dom = hasDom()
  const params: DocumentInitParameters = {
    // pdf.js transfers the buffer to its worker; keep the caller's bytes intact.
    data: bytes.slice(),
    worker,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
    // FontFace loading needs document.fonts; in a worker glyphs are drawn as paths.
    disableFontFace: !dom,
    useWorkerFetch: true,
  }
  if (!dom) {
    params.CanvasFactory = OffscreenCanvasFactory
    params.FilterFactory = NoFilterFactory
  }
  const urls = {
    standardFontDataUrl: options.standardFontDataUrl,
    cMapUrl: options.cMapUrl,
    wasmUrl: options.wasmUrl,
    iccUrl: options.iccUrl,
  }
  for (const [name, value] of Object.entries(urls)) {
    if (value !== undefined) params[name as keyof typeof urls] = absolute(value)
  }
  return params
}

function absolute(url: string | URL): string {
  return new URL(url, globalThis.location?.href).href
}

async function renderPage(
  pdfjs: PdfJs,
  doc: PDFDocumentProxy,
  index: number,
  width: number,
  height: number,
): Promise<ImageBitmap> {
  const page = await doc.getPage(index + 1)
  try {
    const unit = page.getViewport({ scale: 1 })
    const scaleX = width / unit.width
    const scaleY = height / unit.height
    const canvas = createCanvas(width, height)
    try {
      // `print` renders without requestAnimationFrame, which stalls in background tabs.
      await page.render({
        canvas: canvas as HTMLCanvasElement,
        viewport: page.getViewport({ scale: scaleX }),
        transform: [1, 0, 0, scaleY / scaleX, 0, 0],
        intent: 'print',
        annotationMode: pdfjs.AnnotationMode.DISABLE,
      }).promise
      return await createImageBitmap(canvas)
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  } finally {
    page.cleanup()
  }
}

// A <canvas> on the main thread lets pdf.js use its SVG filters; workers get an OffscreenCanvas.
function createCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (!hasDom()) return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}
