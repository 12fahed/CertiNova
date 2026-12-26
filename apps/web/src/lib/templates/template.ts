import type { Background } from '@certinova/render'
import {
  describePageSize,
  isPageSideValid,
  MAX_PAGE_PT,
  MIN_PAGE_PT,
  resolvePaper,
  type PageSize,
  type PaperChoice,
  type SizeResult,
} from '@/lib/design/paper.ts'
import { roundPt } from '@/lib/design/units.ts'
import type { ImageCodec } from './image-convert.ts'
import { prepareImageBytes, type PreparedImage } from './image-file.ts'
import { pdfErrorMessage, readPdfPages } from './pdf-pages.ts'
import { checkFile, type FileCheckOptions } from './template-file.ts'

/** The pixel density "Match image" assumes: sharp enough in print, a sensible page for photos. */
export const MATCH_DPI = 150

export type PreparedTemplate =
  | ({ readonly kind: 'image' } & PreparedImage)
  | {
      readonly kind: 'pdf'
      readonly name: string
      readonly mime: 'application/pdf'
      readonly bytes: Uint8Array
      readonly pages: readonly PageSize[]
    }

export type PrepareResult =
  | { readonly ok: true; readonly template: PreparedTemplate }
  | { readonly ok: false; readonly message: string }

export interface PrepareDeps {
  readonly codec?: ImageCodec
  readonly readPdf?: (bytes: Uint8Array) => Promise<PageSize[]>
}

async function readChecked(file: File, options?: FileCheckOptions) {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const check = checkFile(file, head, options)
  if (!check.ok) return check
  return { ...check, bytes: new Uint8Array(await file.arrayBuffer()) }
}

/** Checks, converts and measures an uploaded template. Nothing is stored yet. */
export async function prepareTemplate(file: File, deps: PrepareDeps = {}): Promise<PrepareResult> {
  const read = await readChecked(file)
  if (!read.ok) return read
  const { name } = file
  if (read.format === 'pdf') {
    try {
      const pages = await (deps.readPdf ?? readPdfPages)(read.bytes)
      return {
        ok: true,
        template: { kind: 'pdf', name, mime: 'application/pdf', bytes: read.bytes, pages },
      }
    } catch (error) {
      return { ok: false, message: pdfErrorMessage(error, name) }
    }
  }
  const image = await prepareImageBytes(name, read.bytes, read.format, deps.codec)
  return image.ok ? { ok: true, template: { kind: 'image', ...image.image } } : image
}

/** An image or signature for an image element: PNG, JPEG or WebP up to 10 MB. */
export async function prepareImage(file: File, codec?: ImageCodec) {
  const read = await readChecked(file, { formats: ['png', 'jpeg', 'webp'], what: 'Images' })
  if (!read.ok) return read
  if (read.format === 'pdf') return { ok: false as const, message: 'Unexpected PDF' }
  return prepareImageBytes(file.name, read.bytes, read.format, codec)
}

/**
 * A page for an image at MATCH_DPI. Images too small or too large for a page are scaled to the
 * nearest allowed size, keeping their shape as far as the limits allow.
 */
export function matchImageSize(pixels: { width: number; height: number }): {
  size: PageSize
  scaled: boolean
} {
  const ptPerPx = 72 / MATCH_DPI
  let width = pixels.width * ptPerPx
  let height = pixels.height * ptPerPx
  const grow = Math.max(1, MIN_PAGE_PT / Math.min(width, height))
  const shrink = Math.min(1, MAX_PAGE_PT / Math.max(width * grow, height * grow))
  const factor = grow * shrink
  width = Math.min(MAX_PAGE_PT, Math.max(MIN_PAGE_PT, width * factor))
  height = Math.min(MAX_PAGE_PT, Math.max(MIN_PAGE_PT, height * factor))
  return { size: { width: roundPt(width), height: roundPt(height) }, scaled: factor !== 1 }
}

export function matchImageNote(pixels: { width: number; height: number }): string {
  const { size, scaled } = matchImageSize(pixels)
  const base = `${pixels.width} × ${pixels.height} px at ${MATCH_DPI} dpi gives ${describePageSize(size)}.`
  return scaled ? `${base} The image was too small or too large, so the page is scaled.` : base
}

/** How the page is sized when a template is applied. */
export type TemplatePageChoice =
  | PaperChoice
  /** Images: the page takes the image's shape at MATCH_DPI. PDFs: the page's own size. */
  | { readonly kind: 'match' }
  /** Changing the template of a design: keep its page size. */
  | { readonly kind: 'keep'; readonly size: PageSize }

export function templatePageSize(
  template: PreparedTemplate,
  choice: TemplatePageChoice,
  pdfPage = 0,
): SizeResult {
  if (template.kind === 'pdf') {
    // The PDF page is stretched to fill the page, so the page takes the PDF page's size.
    const size = template.pages[pdfPage]
    if (!size) return { ok: false, message: 'That page does not exist.' }
    if (!isPageSideValid(size.width) || !isPageSideValid(size.height)) {
      return { ok: false, message: 'This PDF page is too small or too large for a certificate.' }
    }
    return { ok: true, size }
  }
  if (choice.kind === 'match') return { ok: true, size: matchImageSize(template.pixels).size }
  if (choice.kind === 'keep') return { ok: true, size: choice.size }
  return resolvePaper(choice)
}

export function templateBackground(
  template: PreparedTemplate,
  sha256: string,
  pdfPage = 0,
): Background {
  if (template.kind === 'pdf') return { kind: 'pdf', asset: sha256, page: pdfPage }
  return { kind: 'image', asset: sha256, fit: 'cover' }
}
