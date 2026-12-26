import type { DesignDocument, Element, Field, TextElement } from '../design/types.ts'
import type { AssetResolver } from '../layout/types.ts'

export const HASH_A = 'a'.repeat(64)
export const HASH_B = 'b'.repeat(64)

export const SYSTEM = {
  shortId: 'K7QX-2M9D',
  issueDate: new Date(Date.UTC(2026, 2, 5)),
  expiryDate: new Date(Date.UTC(2028, 11, 31)),
}

export function textElement(overrides: Partial<TextElement> = {}): TextElement {
  return {
    id: 't1',
    name: 'Text',
    type: 'text',
    x: 100,
    y: 100,
    width: 400,
    height: 60,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    runs: [{ field: 'name' }],
    style: {
      font: { family: 'bundled:noto-sans', weight: 400, italic: false },
      size: 24,
      color: '#141413',
      lineHeight: 1.2,
      letterSpacing: 0,
      transform: 'none',
    },
    align: 'left',
    valign: 'top',
    fit: 'none',
    minSize: 8,
    lang: 'en',
    ...overrides,
  }
}

export function design(elements: Element[], fields?: Field[]): DesignDocument {
  return {
    format: 'certinova.design',
    v: 1,
    page: { width: 841.89, height: 595.28, background: { kind: 'color', color: '#FFFFFF' } },
    fields: fields ?? [
      { key: 'name', label: 'Name', role: 'name', sample: 'Priya Sharma' },
      { key: 'course', label: 'Course', sample: 'Data Science' },
      { key: 'photo', label: 'Photo' },
    ],
    elements,
  }
}

export const IMAGES: AssetResolver = {
  async imageSize(sha256) {
    return sha256 === HASH_A ? { width: 400, height: 200 } : undefined
  },
  async photo(value) {
    return value === 'priya.jpg' ? { asset: HASH_B, width: 300, height: 400 } : undefined
  },
}
