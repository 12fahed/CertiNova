import type { PageSize } from '@/lib/design/paper.ts'
import { roundPt } from '@/lib/design/units.ts'

export class PdfReadError extends Error {
  constructor(readonly reason: 'unreadable' | 'encrypted' | 'empty') {
    super(reason)
    this.name = 'PdfReadError'
  }
}

interface Box {
  width: number
  height: number
}

/** Page size as viewers show it: the crop box, turned by `/Rotate`. */
export function displayedSize(cropBox: Box, rotation: number): PageSize {
  const quarter = ((((Math.round(rotation / 90) * 90) % 360) + 360) % 360) / 90
  const turned = quarter % 2 === 1
  const width = Math.abs(turned ? cropBox.height : cropBox.width)
  const height = Math.abs(turned ? cropBox.width : cropBox.height)
  return { width: roundPt(width), height: roundPt(height) }
}

/** Sizes of every page of a PDF, in pt. pdf-lib loads only when a PDF is picked. */
export async function readPdfPages(bytes: Uint8Array): Promise<PageSize[]> {
  const { PDFDocument } = await import('pdf-lib')
  let pages: PageSize[]
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
    // The PDF painter cannot embed pages of an encrypted file.
    if (doc.isEncrypted) throw new PdfReadError('encrypted')
    pages = doc.getPages().map((page) => displayedSize(page.getCropBox(), page.getRotation().angle))
  } catch (error) {
    throw error instanceof PdfReadError ? error : new PdfReadError('unreadable')
  }
  if (pages.length === 0) throw new PdfReadError('empty')
  return pages
}

export function pdfErrorMessage(error: unknown, name: string): string {
  const reason = error instanceof PdfReadError ? error.reason : 'unreadable'
  switch (reason) {
    case 'encrypted':
      return `“${name}” is password-protected. Save it without a password and upload it again.`
    case 'empty':
      return `“${name}” has no pages.`
    default:
      return `“${name}” could not be read as a PDF.`
  }
}
