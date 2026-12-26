import type { DesignDocument, Element, Field } from '@certinova/render'

export interface Paper {
  size: 'A4' | 'Letter'
  orientation: 'landscape' | 'portrait'
  /** pt */
  width: number
  /** pt */
  height: number
}

export interface Starter {
  id: string
  name: string
  description: string
  paper: Paper
  /** The vector PDF background. Load its bytes, store them as an asset, pass the SHA-256 below. */
  template: URL
  createDocument(templateSha256: string): DesignDocument
}

export function design(
  paper: Paper,
  templateSha256: string,
  fields: Field[],
  elements: Element[],
): DesignDocument {
  return {
    format: 'certinova.design',
    v: 1,
    page: {
      width: paper.width,
      height: paper.height,
      background: { kind: 'pdf', asset: templateSha256, page: 0 },
    },
    fields,
    elements,
  }
}
