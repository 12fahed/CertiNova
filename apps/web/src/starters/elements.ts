import type {
  FontRef,
  PhotoElement,
  QrElement,
  Run,
  TextElement,
  TextStyle,
} from '@certinova/render'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

const FLAGS = { rotation: 0, opacity: 1, locked: false, hidden: false }

export const A4_LANDSCAPE = {
  size: 'A4',
  orientation: 'landscape',
  width: 841.89,
  height: 595.28,
} as const
export const A4_PORTRAIT = {
  size: 'A4',
  orientation: 'portrait',
  width: 595.28,
  height: 841.89,
} as const
export const LETTER_LANDSCAPE = {
  size: 'Letter',
  orientation: 'landscape',
  width: 792,
  height: 612,
} as const

export function font(id: string, weight = 400, italic = false): FontRef {
  return { family: `bundled:${id}`, weight, italic }
}

export function box(x: number, y: number, width: number, height: number): Box {
  return { x, y, width, height }
}

type Style = Pick<TextStyle, 'font' | 'size' | 'color'> & Partial<TextStyle>
type Layout = Partial<
  Pick<TextElement, 'align' | 'valign' | 'fit' | 'minSize' | 'maxLines' | 'lang'>
>

/** Centred, single line, shrinking to 60 % by default. */
export function text(
  id: string,
  name: string,
  at: Box,
  runs: Run[],
  style: Style,
  layout: Layout = {},
): TextElement {
  return {
    id,
    name,
    type: 'text',
    ...at,
    ...FLAGS,
    runs,
    style: { lineHeight: 1.2, letterSpacing: 0, transform: 'none', ...style },
    align: 'center',
    valign: 'middle',
    fit: 'shrink',
    minSize: Math.round(style.size * 0.6 * 4) / 4,
    lang: 'en',
    ...layout,
  }
}

export function verifyQr(id: string, at: Box, dark: string, light: string | null): QrElement {
  return { id, name: 'Verification QR', type: 'qr', kind: 'verify', ...at, ...FLAGS, dark, light }
}

export function photo(id: string, field: string, at: Box, radius: number): PhotoElement {
  return { id, name: 'Photo', type: 'photo', ...at, ...FLAGS, field, fit: 'cover', radius }
}
