import type { ImageElement, PhotoElement, QrElement, TextElement } from '../design/types.ts'
import { HASH_A, textElement } from './fixtures.ts'

// Element builders without Node APIs, for Node and browser tests.

/** A text element with style overrides. */
export function text(
  overrides: Partial<TextElement> = {},
  style: Partial<TextElement['style']> = {},
): TextElement {
  const base = textElement(overrides)
  return { ...base, style: { ...base.style, ...style } }
}

export const font = (family: string, weight = 400, italic = false) => ({
  family: family.includes(':') ? family : `bundled:${family}`,
  weight,
  italic,
})

const base = (id: string, box: { x: number; y: number; width: number; height: number }) => ({
  id,
  name: id,
  ...box,
  rotation: 0,
  opacity: 1,
  locked: false,
  hidden: false,
})

export function image(overrides: Partial<ImageElement> = {}): ImageElement {
  const box = { x: 40, y: 40, width: 120, height: 120 }
  return { ...base('logo', box), type: 'image', asset: HASH_A, fit: 'contain', ...overrides }
}

export function photo(overrides: Partial<PhotoElement> = {}): PhotoElement {
  const box = { x: 640, y: 40, width: 150, height: 150 }
  return {
    ...base('photo', box),
    type: 'photo',
    field: 'photo',
    fit: 'cover',
    radius: 75,
    ...overrides,
  }
}

export function qr(overrides: Partial<QrElement> = {}): QrElement {
  const box = { x: 700, y: 460, width: 100, height: 100 }
  return {
    ...base('qr', box),
    type: 'qr',
    kind: 'verify',
    dark: '#141413',
    light: '#FFFFFF',
    ...overrides,
  }
}
