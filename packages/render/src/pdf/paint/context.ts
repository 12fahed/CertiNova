import { PDFName, type PDFPageLeaf, type PDFRef } from 'pdf-lib'
import type { EmbeddedImage, TemplatePage } from '../assets.ts'
import type { ContentBuilder } from '../content.ts'
import type { EmbeddedFont } from '../fonts/embedded-font.ts'

/** Everything a painter needs, resolved before painting starts. */
export interface PaintContext {
  readonly content: ContentBuilder
  readonly resources: PageResources
  font(key: string): EmbeddedFont
  image(key: string): EmbeddedImage
  template(key: string, page: number): TemplatePage | null
  /** ExtGState with fill alpha `opacity`, shared across the document. */
  opacityState(opacity: number): PDFRef
}

/** Names objects in one new page's resource dictionary: F1, X1, GS1 and so on, once each. */
export class PageResources {
  private readonly names = new Map<PDFRef, string>()
  private readonly counts = { F: 0, X: 0, GS: 0 }

  constructor(private readonly node: PDFPageLeaf) {}

  font(ref: PDFRef): string {
    return this.name(ref, 'F', (name) => this.node.setFontDictionary(name, ref))
  }

  xObject(ref: PDFRef): string {
    return this.name(ref, 'X', (name) => this.node.setXObject(name, ref))
  }

  extGState(ref: PDFRef): string {
    return this.name(ref, 'GS', (name) => this.node.setExtGState(name, ref))
  }

  private name(ref: PDFRef, tag: 'F' | 'X' | 'GS', set: (name: PDFName) => void): string {
    let name = this.names.get(ref)
    if (name === undefined) {
      const pdfName = PDFName.of(`${tag}${++this.counts[tag]}`)
      set(pdfName)
      name = pdfName.toString()
      this.names.set(ref, name)
    }
    return name
  }
}

/** Sets the op's fill alpha when it is below 1. */
export function applyOpacity(context: PaintContext, opacity: number): void {
  if (opacity >= 1) return
  context.content.graphicsState(context.resources.extGState(context.opacityState(opacity)))
}
