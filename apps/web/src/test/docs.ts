import {
  parseDesign,
  type Base,
  type DesignDocument,
  type Element,
  type Field,
  type PhotoElement,
  type QrElement,
  type TextElement,
} from '@certinova/render'
import { createDesignSession } from '@/lib/studio/design-session.ts'
import type { DocumentGuard } from '@/lib/design/verify-qr.ts'
import { memoryDesignStore } from './design-store.ts'

/** Throws with the format error when `doc` is not a valid design. */
export function valid(doc: DesignDocument): DesignDocument {
  const parsed = parseDesign(doc)
  if (!parsed.ok) throw new Error(`${parsed.code} at ${parsed.path}: ${parsed.message}`)
  return parsed.value
}

function base(id: string, box: Partial<Base>): Base {
  return {
    id,
    name: id,
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    ...box,
  }
}

export function text(id: string, box: Partial<TextElement> = {}): TextElement {
  return {
    ...base(id, box),
    type: 'text',
    runs: [{ text: id }],
    style: {
      font: { family: 'bundled:inter', weight: 400, italic: false },
      size: 20,
      color: '#141413',
      lineHeight: 1.2,
      letterSpacing: 0,
      transform: 'none',
    },
    align: 'center',
    valign: 'middle',
    fit: 'shrink',
    minSize: 10,
    lang: 'en',
    ...box,
  }
}

export function qr(id: string, box: Partial<QrElement> = {}): QrElement {
  return {
    ...base(id, { width: 60, height: 60, ...box }),
    type: 'qr',
    kind: 'plain',
    runs: [{ text: 'https://example.com' }],
    dark: '#141413',
    light: '#FFFFFF',
    ...box,
  } as QrElement
}

export function photo(id: string, field: string, box: Partial<PhotoElement> = {}): PhotoElement {
  return { ...base(id, box), type: 'photo', field, fit: 'cover', radius: 0, ...box }
}

export const NAME: Field = { key: 'name', label: 'Name', role: 'name', sample: 'Asha' }

/** A 400 × 300 pt page with the given elements, valid by construction. */
export function design(elements: Element[], fields: Field[] = [NAME]): DesignDocument {
  return valid({
    format: 'certinova.design',
    v: 1,
    page: { width: 400, height: 300, background: { kind: 'color', color: '#FFFFFF' } },
    fields,
    elements,
  })
}

export async function openSession(doc: DesignDocument, guard?: DocumentGuard) {
  const store = memoryDesignStore(doc)
  const session = createDesignSession('d1', store, {
    autosaveDelay: 60_000,
    ...(guard && { guard }),
  })
  await session.load()
  return { store, session }
}
