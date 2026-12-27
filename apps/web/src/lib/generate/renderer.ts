import type { FontSource } from '@certinova/fonts'
import type { LayoutResult, Scene, Shaper } from '@certinova/render'
import {
  createLayoutEngine,
  loadHarfBuzzShaper,
  type LayoutEngine,
  type PhotoInfo,
} from '@certinova/render/layout'
import type * as PdfModule from '@certinova/render/pdf'
import type { PdfDocumentBuilder, PdfResources } from '@certinova/render/pdf'
import { RowError, toRowFailure } from './errors.ts'
import type {
  AssetData,
  PageTask,
  RowResult,
  RowTask,
  ThreadContext,
  ThreadReplies,
} from './protocol.ts'

export type AssetReader = (key: string) => Promise<AssetData | undefined>

export type PdfPainter = Pick<typeof PdfModule, 'renderPdf' | 'createPdfDocument'>

export interface PngPainter {
  render(scene: Scene, scale: number, recordUrl?: string): Promise<Uint8Array>
  dispose(): Promise<void>
}

/** The painters load on first use, so a PNG thread never loads pdf-lib and the reverse. */
export interface PainterLoaders {
  pdf(): Promise<PdfPainter>
  png(read: AssetReader): Promise<PngPainter>
}

export const defaultPainters: PainterLoaders = {
  pdf: () => import('@certinova/render/pdf'),
  async png(read) {
    const canvas = await import('@certinova/render/canvas')
    const loaders = canvas.createResourceLoaders({ asset: read })
    return {
      async render(scene, scale, recordUrl) {
        const resources = await canvas.prepareResources(scene, loaders, scale)
        if (resources.missing.length > 0) {
          throw new RowError('asset_missing', `missing ${resources.missing.join(', ')}`)
        }
        return canvas.renderToPng(scene, resources, scale, recordUrl ? { recordUrl } : {})
      },
      dispose: () => loaders.dispose(),
    }
  },
}

export interface ThreadRendererOptions {
  /** Bundled fonts: the web source in browsers, the Node source in tests. */
  readonly fonts: FontSource
  readonly shaper?: () => Promise<Shaper>
  readonly painters?: PainterLoaders
  /** Runs between rows: the page fallback yields to the browser here. */
  readonly betweenRows?: () => Promise<void>
}

/** One thread's layout engine and painters. Calls must not overlap: the handler queues them. */
export interface ThreadRenderer {
  init(context: ThreadContext): Promise<void>
  render(
    rows: readonly RowTask[],
    assets: Record<string, AssetData>,
  ): Promise<ThreadReplies['render']>
  layout(rows: readonly RowTask[]): Promise<ThreadReplies['layout']>
  addPages(
    part: number,
    pages: readonly PageTask[],
    assets: Record<string, AssetData>,
  ): Promise<ThreadReplies['part-add']>
  savePart(part: number): Promise<ThreadReplies['part-save']>
  dispose(): Promise<void>
}

export function createThreadRenderer(options: ThreadRendererOptions): ThreadRenderer {
  const painters = options.painters ?? defaultPainters
  let context: ThreadContext | null = null
  let engine: Promise<LayoutEngine> | null = null
  let photos: Readonly<Record<string, PhotoInfo>> = {}
  let taskAssets: Record<string, AssetData> = {}
  let png: Promise<PngPainter> | null = null
  const parts = new Map<number, Promise<PdfDocumentBuilder>>()

  const current = (): ThreadContext => {
    if (!context) throw new Error('the thread has no job')
    return context
  }
  const read: AssetReader = async (key) => taskAssets[key] ?? current().assets[key]
  const resources = (): PdfResources => ({
    fonts: { bundled: options.fonts, assets: async (sha256) => (await read(sha256))?.bytes },
    assets: read,
  })

  function getEngine(): Promise<LayoutEngine> {
    engine ??= (options.shaper ?? loadHarfBuzzShaper)().then((shaper) =>
      createLayoutEngine({
        shaper,
        fonts: resources().fonts,
        assets: {
          imageSize: async (sha256) => current().imageSizes[sha256],
          photo: async (value) => photos[value],
        },
      }),
    )
    engine.catch(() => (engine = null))
    return engine
  }

  async function layoutRow(row: RowTask, outlines: boolean): Promise<LayoutResult> {
    const ready = await getEngine()
    photos = row.photos
    const result = await ready.layout({
      design: current().design,
      row: row.values,
      system: row.system,
      outlines,
      ...(row.verifyUrl && { verifyUrl: row.verifyUrl }),
    })
    if (!result.ok) throw new RowError(result.code, result.message)
    const missing = result.value.report.missingPhotos[0]
    if (missing) {
      throw new RowError('photo_missing', `No photo for "${missing.value}" (${missing.field})`)
    }
    return result.value
  }

  async function paint(row: RowTask): Promise<Uint8Array> {
    const ctx = current()
    const { scene } = await layoutRow(row, ctx.painter === 'png')
    if (ctx.painter === 'png') {
      png ??= painters.png(read)
      return (await png).render(scene, ctx.pngScale, row.verifyUrl)
    }
    const pdf = await painters.pdf()
    const result = await pdf.renderPdf(scene, resources(), {
      title: ctx.title,
      ...(row.verifyUrl && { record: row.verifyUrl }),
    })
    if (!result.ok) throw new RowError(result.code, result.message)
    return result.value
  }

  async function each<T extends { readonly index: number }, R>(
    items: readonly T[],
    run: (item: T) => Promise<R>,
  ): Promise<RowResult<R>[]> {
    const out: RowResult<R>[] = []
    for (const item of items) {
      try {
        out.push({ index: item.index, value: await run(item) })
      } catch (error) {
        out.push({ index: item.index, failure: toRowFailure(error) })
      }
      await options.betweenRows?.()
    }
    return out
  }

  async function withAssets<R>(assets: Record<string, AssetData>, run: () => Promise<R>) {
    taskAssets = assets
    try {
      return await run()
    } finally {
      taskAssets = {}
    }
  }

  return {
    async init(next) {
      await png?.then((painter) => painter.dispose())
      png = null
      parts.clear()
      context = next
      await getEngine()
    },
    render: (rows, assets) => withAssets(assets, async () => ({ files: await each(rows, paint) })),
    async layout(rows) {
      return { scenes: await each(rows, async (row) => (await layoutRow(row, false)).scene) }
    },
    addPages(part, pages, assets) {
      return withAssets(assets, async () => {
        let doc = parts.get(part)
        if (!doc) {
          doc = painters
            .pdf()
            .then((pdf) => pdf.createPdfDocument(resources(), { title: current().title }))
          parts.set(part, doc)
        }
        const builder = await doc
        return {
          pages: await each(pages, async ({ scene }) => {
            const added = await builder.addPage(scene)
            if (!added.ok) throw new RowError(added.code, added.message)
            return null
          }),
        }
      })
    },
    async savePart(part) {
      const doc = parts.get(part)
      parts.delete(part)
      const builder = doc && (await doc)
      if (!builder || builder.pageCount === 0) return { bytes: null }
      return { bytes: await builder.save() }
    },
    async dispose() {
      parts.clear()
      await png?.then((painter) => painter.dispose())
      png = null
      context = null
    },
  }
}
