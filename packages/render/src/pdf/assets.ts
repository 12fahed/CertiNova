import { PDFDocument, type PDFEmbeddedPage, type PDFImage } from 'pdf-lib'

export interface EmbeddedImage {
  readonly image: PDFImage
  /** EXIF orientation (JPEG), 1 = upright. */
  readonly orientation: number
  /** Upright size in pixels, which scene `src` rects use. */
  readonly width: number
  readonly height: number
}

export interface TemplatePage {
  readonly page: PDFEmbeddedPage
  /** The page's /Rotate: 0, 90, 180 or 270 degrees clockwise. */
  readonly rotation: 0 | 90 | 180 | 270
}
import { RenderError, RenderErrorCode } from '../errors.ts'
import { isTransposed, jpegOrientation } from './exif.ts'
import type { PdfAsset, PdfAssetLoader } from './types.ts'

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_MAGIC = [0xff, 0xd8, 0xff]
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] // %PDF-

/** Embeds each image and template page once per document, by asset key. */
export class AssetCache {
  private readonly images = new Map<string, Promise<EmbeddedImage>>()
  private readonly templates = new Map<string, Promise<PDFDocument>>()
  private readonly pages = new Map<string, Promise<TemplatePage | null>>()

  constructor(
    private readonly doc: PDFDocument,
    private readonly load: PdfAssetLoader,
  ) {}

  image(key: string): Promise<EmbeddedImage> {
    return cached(this.images, key, () => this.embedImage(key))
  }

  /** The page as a form XObject, or null when the page has no content. */
  templatePage(key: string, page: number): Promise<TemplatePage | null> {
    return cached(this.pages, `${key}#${page}`, () => this.embedTemplatePage(key, page))
  }

  private async embedImage(key: string): Promise<EmbeddedImage> {
    const asset = await this.asset(key)
    const png = asset.mime === 'image/png' && starts(asset.bytes, PNG_MAGIC)
    const jpeg = asset.mime === 'image/jpeg' && starts(asset.bytes, JPEG_MAGIC)
    if (!png && !jpeg) {
      throw new RenderError(
        RenderErrorCode.ImageFormatUnsupported,
        `image ${key}: only PNG and JPEG can be drawn (got ${asset.mime})`,
      )
    }
    try {
      const image = png
        ? await this.doc.embedPng(asset.bytes)
        : await this.doc.embedJpg(asset.bytes)
      await image.embed()
      const orientation = jpeg ? jpegOrientation(asset.bytes) : 1
      const [width, height] = isTransposed(orientation)
        ? [image.height, image.width]
        : [image.width, image.height]
      return { image, orientation, width, height }
    } catch (error) {
      throw new RenderError(
        RenderErrorCode.ImageFormatUnsupported,
        `image ${key}: ${(error as Error).message}`,
      )
    }
  }

  private async embedTemplatePage(key: string, index: number): Promise<TemplatePage | null> {
    const source = await cached(this.templates, key, () => this.loadTemplate(key))
    if (!Number.isInteger(index) || index < 0 || index >= source.getPageCount()) {
      throw new RenderError(
        RenderErrorCode.PdfTemplateInvalid,
        `template ${key} has no page ${index + 1} (it has ${source.getPageCount()})`,
      )
    }
    const page = source.getPage(index)
    // pdf-lib keeps a failed embed and retries it on save, so blank pages are skipped up front.
    if (!page.node.Contents()) return null
    const crop = page.getCropBox()
    try {
      const embedded = await this.doc.embedPage(page, {
        left: crop.x,
        bottom: crop.y,
        right: crop.x + crop.width,
        top: crop.y + crop.height,
      })
      await embedded.embed()
      return { page: embedded, rotation: quarterTurns(page.getRotation().angle) }
    } catch (error) {
      throw new RenderError(
        RenderErrorCode.PdfTemplateInvalid,
        `template ${key}: ${(error as Error).message}`,
      )
    }
  }

  private async loadTemplate(key: string): Promise<PDFDocument> {
    const asset = await this.asset(key)
    if (asset.mime !== 'application/pdf' || !starts(asset.bytes, PDF_MAGIC)) {
      throw new RenderError(RenderErrorCode.PdfTemplateInvalid, `template ${key} is not a PDF`)
    }
    try {
      const doc = await PDFDocument.load(asset.bytes, { updateMetadata: false })
      doc.getPageCount() // pdf-lib parses leniently; this fails on files without a page tree
      return doc
    } catch (error) {
      throw new RenderError(
        RenderErrorCode.PdfTemplateInvalid,
        `template ${key}: ${(error as Error).message}`,
      )
    }
  }

  private async asset(key: string): Promise<PdfAsset> {
    const asset = await this.load(key)
    if (!asset) throw new RenderError(RenderErrorCode.AssetMissing, `asset ${key} is not available`)
    return asset
  }
}

function cached<T>(map: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let pending = map.get(key)
  if (!pending) {
    pending = make()
    map.set(key, pending)
    pending.catch(() => map.delete(key))
  }
  return pending
}

function quarterTurns(angle: number): TemplatePage['rotation'] {
  const turn = (((Math.round(angle / 90) * 90) % 360) + 360) % 360
  return turn as TemplatePage['rotation']
}

function starts(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((byte, i) => bytes[i] === byte)
}
