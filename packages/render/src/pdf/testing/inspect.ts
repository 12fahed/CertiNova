import type { PDFDocument } from 'pdf-lib'
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  type PDFPage,
} from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

/** Text of each page as pdf.js extracts it, items joined in content order. */
export async function pdfjsText(bytes: Uint8Array): Promise<string[]> {
  const task = load(bytes)
  const doc = await task.promise
  const pages: string[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''))
  }
  await task.destroy()
  return pages
}

/** pdf.js text items of page 1, with their transform. */
export async function pdfjsItems(
  bytes: Uint8Array,
): Promise<{ str: string; transform: number[]; fontName: string }[]> {
  const task = load(bytes)
  const content = await (await (await task.promise).getPage(1)).getTextContent()
  await task.destroy()
  return content.items.flatMap((item) =>
    'str' in item ? [{ str: item.str, transform: item.transform, fontName: item.fontName }] : [],
  )
}

function load(bytes: Uint8Array) {
  return getDocument({ data: bytes.slice(), verbosity: 0 })
}

export function pageContent(page: PDFPage): string {
  const contents = page.node.Contents()
  const streams = contents instanceof PDFArray ? contents.asArray() : contents ? [contents] : []
  return streams
    .map((entry) => {
      const stream = page.doc.context.lookup(entry)
      if (!(stream instanceof PDFRawStream)) throw new Error('expected a raw stream')
      return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode())
    })
    .join('\n')
}

export function streamBytes(doc: PDFDocument, ref: unknown): Uint8Array {
  const stream = ref instanceof PDFRef ? doc.context.lookup(ref) : ref
  if (!(stream instanceof PDFRawStream)) throw new Error('expected a raw stream')
  return decodePDFRawStream(stream).decode()
}

export interface FontObjects {
  readonly type0: PDFDict
  readonly cidFont: PDFDict
  readonly descriptor: PDFDict
  readonly fontFile: PDFStream
}

/** The Type0 fonts of a document, by object number. */
export function documentFonts(doc: PDFDocument): Map<string, FontObjects> {
  const out = new Map<string, FontObjects>()
  for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue
    if (object.get(PDFName.of('Subtype')) !== PDFName.of('Type0')) continue
    const cidFont = object.lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict)
    const descriptor = cidFont.lookup(PDFName.of('FontDescriptor'), PDFDict)
    const file =
      descriptor.lookup(PDFName.of('FontFile2')) ?? descriptor.lookup(PDFName.of('FontFile3'))
    if (!(file instanceof PDFStream)) throw new Error('font without a font file')
    out.set(ref.toString(), { type0: object, cidFont, descriptor, fontFile: file })
  }
  return out
}

/** Font resource refs used by each page. */
export function pageFontRefs(page: PDFPage): string[] {
  const resources = page.node.Resources()
  const fonts = resources?.lookupMaybe(PDFName.of('Font'), PDFDict)
  if (!fonts) return []
  return fonts.values().map((value) => String(value))
}
