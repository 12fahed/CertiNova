import { parseVerifyUrl } from '@certinova/record'
import { PDF_INFO_KEY, buildXmpPacket } from '@certinova/record/pdf'
import { PDFDict, PDFName, PDFRef, PDFString, type PDFDocument, type SaveOptions } from 'pdf-lib'

// Object streams would compress the Info dictionary and hide it from the byte scanner in
// @certinova/record/pdf, so documents carrying a record are saved without them.
export const RECORD_PDF_SAVE_OPTIONS: SaveOptions = { useObjectStreams: false }

const PRINTABLE_ASCII = /^[\x20-\x7e]+$/

/**
 * Stores the verify URL in an uncompressed XMP metadata stream and in the Info dictionary
 * under /CertiNovaRecord. Save with RECORD_PDF_SAVE_OPTIONS.
 */
export function attachRecordToPdf(doc: PDFDocument, url: string): void {
  if (!PRINTABLE_ASCII.test(url) || !parseVerifyUrl(url).ok) {
    throw new TypeError('expected a CertiNova verify URL')
  }
  const { context, catalog } = doc
  const xmp = new TextEncoder().encode(buildXmpPacket(url))
  const metadata = context.stream(xmp, { Type: 'Metadata', Subtype: 'XML', Length: xmp.length })
  // pdf-lib writes every registered object, so drop the old packet rather than orphan it.
  const previous = catalog.get(PDFName.of('Metadata'))
  if (previous instanceof PDFRef) context.delete(previous)
  catalog.set(PDFName.of('Metadata'), context.register(metadata))
  infoDict(doc).set(PDFName.of(PDF_INFO_KEY), PDFString.of(escapeLiteral(url)))
}

export async function savePdfWithRecord(doc: PDFDocument, url: string): Promise<Uint8Array> {
  attachRecordToPdf(doc, url)
  return doc.save(RECORD_PDF_SAVE_OPTIONS)
}

function infoDict(doc: PDFDocument): PDFDict {
  const { context } = doc
  const existing = context.trailerInfo.Info && context.lookup(context.trailerInfo.Info)
  if (existing instanceof PDFDict) return existing
  const info = context.obj({})
  context.trailerInfo.Info = context.register(info)
  return info
}

// PDFString.of writes the value verbatim between parentheses.
function escapeLiteral(text: string): string {
  return text.replace(/[\\()]/g, (char) => `\\${char}`)
}
