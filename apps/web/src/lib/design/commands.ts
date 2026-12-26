import type { Background, Base, DesignDocument, Element, Field } from '@certinova/render'
import type { PageSize } from './paper.ts'

/** Returns the next document. Must not change its input: documents are frozen. */
export type DocumentMutator = (doc: DesignDocument) => DesignDocument

/** Box and flag edits that every element type accepts. */
export type BasePatch = Partial<Omit<Base, 'id'>>

/** Adds elements on top of the paint order, and any fields they need. */
export function addElements(elements: readonly Element[], fields: readonly Field[] = []) {
  return (doc: DesignDocument): DesignDocument => ({
    ...doc,
    fields: [...doc.fields, ...fields],
    elements: [...doc.elements, ...elements],
  })
}

/** Changes one element. A QR code stays square: a new width or height sets both. */
export function updateElement(id: string, patch: BasePatch): DocumentMutator {
  return replaceElement(id, (element) => {
    const next = { ...element, ...patch } as Element
    if (next.type !== 'qr') return next
    const side = patch.width ?? patch.height
    return side === undefined ? next : { ...next, width: side, height: side }
  })
}

/** Replaces one element with what `change` returns. Unknown IDs leave the document as it is. */
export function replaceElement(id: string, change: (element: Element) => Element): DocumentMutator {
  return (doc) => {
    const index = doc.elements.findIndex((element) => element.id === id)
    if (index < 0) return doc
    const elements = [...doc.elements]
    elements[index] = change(doc.elements[index]!)
    return { ...doc, elements }
  }
}

/** Puts new versions of elements in place, matched by ID. Others stay as they are. */
export function replaceElements(next: readonly Element[]): DocumentMutator {
  const byId = new Map(next.map((element) => [element.id, element]))
  return (doc) => {
    if (!doc.elements.some((e) => byId.has(e.id))) return doc
    return { ...doc, elements: doc.elements.map((e) => byId.get(e.id) ?? e) }
  }
}

export function removeElements(ids: readonly string[]): DocumentMutator {
  const removed = new Set(ids)
  return (doc) => ({ ...doc, elements: doc.elements.filter((element) => !removed.has(element.id)) })
}

/** New background, and optionally a new page size. Elements keep their positions. */
export function setBackground(background: Background, size?: PageSize): DocumentMutator {
  return (doc) => ({
    ...doc,
    page: {
      width: size?.width ?? doc.page.width,
      height: size?.height ?? doc.page.height,
      background,
    },
  })
}

export function replaceDocument(next: DesignDocument): DocumentMutator {
  return () => next
}
