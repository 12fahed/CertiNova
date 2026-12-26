import { PDFDocument, type PDFRef } from 'pdf-lib'
import { RenderError, RenderErrorCode, attemptAsync, ok, type Result } from '../errors.ts'
import { RECORD_PDF_SAVE_OPTIONS, attachRecordToPdf } from '../pdf-record.ts'
import type { Scene } from '../scene/types.ts'
import { AssetCache } from './assets.ts'
import { ContentBuilder, num } from './content.ts'
import { EmbeddedFont } from './fonts/embedded-font.ts'
import { FaceLoader } from './fonts/load-font.ts'
import { PageResources, type PaintContext } from './paint/context.ts'
import { paintScene } from './paint/scene.ts'
import type { PdfMetadata, PdfResources, PdfSaveOptions } from './types.ts'

export interface PdfDocumentBuilder {
  /**
   * Adds the scene as the next page. Pages keep the order of the calls, even when they overlap.
   * Fails with `font_missing`, `font_format_unsupported`, `asset_missing`,
   * `image_format_unsupported` or `pdf_template_invalid`; the page is then not added.
   */
  addPage(scene: Scene): Promise<Result<void>>
  /** Pages added so far. */
  readonly pageCount: number
  /** Writes the font subsets and returns the file. The builder cannot be used afterwards. */
  save(options?: PdfSaveOptions): Promise<Uint8Array>
}

/**
 * A PDF with one page per scene. Fonts are subset once per font key and images and template
 * pages embedded once per asset, across all pages.
 */
export async function createPdfDocument(
  resources: PdfResources,
  metadata: PdfMetadata = {},
): Promise<PdfDocumentBuilder> {
  const doc = await PDFDocument.create({ updateMetadata: false })
  doc.setProducer(metadata.producer ?? 'CertiNova')
  if (metadata.title !== undefined) doc.setTitle(metadata.title)
  if (metadata.author !== undefined) doc.setAuthor(metadata.author)
  if (metadata.date) {
    doc.setCreationDate(metadata.date)
    doc.setModificationDate(metadata.date)
  }
  return new PdfBuilder(doc, resources)
}

/** One scene as a one-page PDF. */
export async function renderPdf(
  scene: Scene,
  resources: PdfResources,
  options: PdfMetadata & PdfSaveOptions = {},
): Promise<Result<Uint8Array>> {
  const builder = await createPdfDocument(resources, options)
  const added = await builder.addPage(scene)
  if (!added.ok) return added
  return ok(await builder.save(options))
}

class PdfBuilder implements PdfDocumentBuilder {
  private readonly faces: FaceLoader
  private readonly assets: AssetCache
  private readonly fonts = new Map<string, Promise<EmbeddedFont>>()
  private readonly opacityStates = new Map<string, PDFRef>()
  private queue: Promise<unknown> = Promise.resolve()
  private saved = false

  constructor(
    private readonly doc: PDFDocument,
    resources: PdfResources,
  ) {
    this.faces = new FaceLoader(resources.fonts)
    this.assets = new AssetCache(doc, resources.assets)
  }

  get pageCount(): number {
    return this.doc.getPageCount()
  }

  addPage(scene: Scene): Promise<Result<void>> {
    const task = this.queue.then(() => attemptAsync(() => this.add(scene)))
    this.queue = task.catch(() => undefined)
    return task
  }

  async save(options: PdfSaveOptions = {}): Promise<Uint8Array> {
    await this.queue
    this.assertOpen()
    this.saved = true
    for (const font of this.fonts.values()) (await font).finish()
    if (options.record !== undefined) attachRecordToPdf(this.doc, options.record)
    return this.doc.save(options.record !== undefined ? RECORD_PDF_SAVE_OPTIONS : {})
  }

  private async add(scene: Scene): Promise<void> {
    this.assertOpen()
    const context = await this.prepare(scene)
    const page = this.doc.addPage([scene.width, scene.height])
    const resources = new PageResources(page.node)
    const content = new ContentBuilder()
    paintScene(scene, { ...context, content, resources })
    const { context: pdf } = this.doc
    page.node.addContentStream(pdf.register(pdf.flateStream(content.toString())))
  }

  // Loads everything the scene needs, one after another so object numbers do not depend on
  // how fast the loaders answer.
  private async prepare(scene: Scene): Promise<Omit<PaintContext, 'content' | 'resources'>> {
    const fonts = new Map<string, EmbeddedFont>()
    const images = new Map<string, Awaited<ReturnType<AssetCache['image']>>>()
    const templates = new Map<string, Awaited<ReturnType<AssetCache['templatePage']>>>()
    const { background } = scene
    if (background.kind === 'image') {
      images.set(background.asset, await this.assets.image(background.asset))
    } else if (background.kind === 'pdf') {
      const key = `${background.asset}#${background.page}`
      templates.set(key, await this.assets.templatePage(background.asset, background.page))
    }
    for (const op of scene.ops) {
      if (op.kind === 'image' && !images.has(op.asset)) {
        images.set(op.asset, await this.assets.image(op.asset))
      }
      if (op.kind !== 'text') continue
      for (const run of op.runs) {
        if (run.glyphs.length > 0 && !fonts.has(run.font)) {
          fonts.set(run.font, await this.font(run.font, scene))
        }
      }
    }
    return {
      font: (key) => fonts.get(key)!,
      image: (key) => images.get(key)!,
      template: (key, page) => templates.get(`${key}#${page}`) ?? null,
      opacityState: (opacity) => this.opacityState(opacity),
    }
  }

  private font(key: string, scene: Scene): Promise<EmbeddedFont> {
    let pending = this.fonts.get(key)
    if (!pending) {
      const sceneFont = scene.fonts[key]
      if (!sceneFont) {
        return Promise.reject(
          new RenderError(RenderErrorCode.FontMissing, `font ${key} is not in scene.fonts`),
        )
      }
      pending = this.faces
        .load(key, sceneFont)
        .then((face) => new EmbeddedFont(this.doc.context, face, key))
      this.fonts.set(key, pending)
      pending.catch(() => this.fonts.delete(key))
    }
    return pending
  }

  private opacityState(opacity: number): PDFRef {
    const alpha = num(Math.max(0, opacity))
    let ref = this.opacityStates.get(alpha)
    if (!ref) {
      const value = Number(alpha)
      ref = this.doc.context.register(
        this.doc.context.obj({ Type: 'ExtGState', ca: value, CA: value }),
      )
      this.opacityStates.set(alpha, ref)
    }
    return ref
  }

  private assertOpen(): void {
    if (this.saved) throw new Error('the PDF document was already saved')
  }
}
