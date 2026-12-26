import type {
  Background,
  Base,
  DesignDocument,
  Element,
  Field,
  ImageElement,
  PhotoElement,
  QrElement,
  Run,
  TextElement,
  TextStyle,
} from '@certinova/render'
import type { PageSize } from './paper.ts'
import { roundPt } from './units.ts'

export const WHITE_BACKGROUND: Background = { kind: 'color', color: '#FFFFFF' }
export const INK = '#141413'
export const SERIF = 'bundled:source-serif-4'
export const SANS = 'bundled:inter'

export const NAME_FIELD: Field = { key: 'name', label: 'Name', role: 'name', sample: 'Your Name' }

/** A short random ID that no element or field of `taken` uses. */
export function newId(taken: Iterable<string> = []): string {
  const used = new Set(taken)
  for (;;) {
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 8)
    if (!used.has(id)) return id
  }
}

export function elementIds(doc: DesignDocument): string[] {
  return doc.elements.map((element) => element.id)
}

/** "Text", then "Text 2", "Text 3"… so layer names stay apart. */
export function uniqueName(doc: DesignDocument, base: string): string {
  const names = new Set(doc.elements.map((element) => element.name))
  if (!names.has(base)) return base
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

function base(id: string, name: string, box: Box): Base {
  return {
    id,
    name,
    x: roundPt(box.x),
    y: roundPt(box.y),
    width: roundPt(box.width),
    height: roundPt(box.height),
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
  }
}

/** A box of `width × height` with its centre at (cx, cy) of the page, in fractions. */
function placed(page: PageSize, width: number, height: number, cx = 0.5, cy = 0.5): Box {
  return { x: page.width * cx - width / 2, y: page.height * cy - height / 2, width, height }
}

function textStyle(family: string, size: number, weight = 400): TextStyle {
  return {
    font: { family, weight, italic: false },
    size: roundPt(size),
    color: INK,
    lineHeight: 1.2,
    letterSpacing: 0,
    transform: 'none',
  }
}

interface TextOptions {
  name: string
  runs: Run[]
  family?: string
  /** Font size as a fraction of the shorter page side. */
  scale?: number
  weight?: number
  /** Box width as a fraction of the page width. */
  widthFraction?: number
  cx?: number
  cy?: number
  fit?: TextElement['fit']
}

export function createText(page: PageSize, id: string, options: TextOptions): TextElement {
  const side = Math.min(page.width, page.height)
  const size = Math.max(6, side * (options.scale ?? 0.045))
  const height = size * 1.6
  const width = page.width * (options.widthFraction ?? 0.6)
  return {
    ...base(id, options.name, placed(page, width, height, options.cx, options.cy)),
    type: 'text',
    runs: options.runs,
    style: textStyle(options.family ?? SERIF, size, options.weight),
    align: 'center',
    valign: 'middle',
    fit: options.fit ?? 'shrink',
    minSize: roundPt(Math.max(4, size / 2)),
    lang: 'en',
  }
}

export function createQr(
  page: PageSize,
  id: string,
  kind: QrElement['kind'],
  name: string,
): QrElement {
  const side = Math.min(page.width, page.height) * 0.16
  const box = placed(page, side, side, 0.12, 0.8)
  const shared = { ...base(id, name, box), type: 'qr' as const, dark: INK, light: '#FFFFFF' }
  if (kind === 'verify') return { ...shared, kind }
  return { ...shared, kind, runs: [{ text: 'https://example.com' }] }
}

export function createImage(
  page: PageSize,
  id: string,
  name: string,
  asset: string,
  pixels: { width: number; height: number },
  placement: { widthFraction: number; cx: number; cy: number },
): ImageElement {
  const width = page.width * placement.widthFraction
  const height = (width * pixels.height) / Math.max(1, pixels.width)
  return {
    ...base(id, name, placed(page, width, height, placement.cx, placement.cy)),
    type: 'image',
    asset,
    fit: 'contain',
  }
}

/** A square photo box, cropped to fill. */
export function createPhoto(page: PageSize, id: string, name: string, field: string): PhotoElement {
  const side = Math.min(page.width, page.height) * 0.22
  return {
    ...base(id, name, placed(page, side, side, 0.15, 0.4)),
    type: 'photo',
    field,
    fit: 'cover',
    radius: 0,
  }
}

/** A new design: a white page with the recipient's name in the middle. */
export function blankDocument(
  page: PageSize,
  background: Background = WHITE_BACKGROUND,
): DesignDocument {
  const name = createText(page, newId(), {
    name: 'Recipient name',
    runs: [{ field: NAME_FIELD.key }],
    scale: 0.08,
    weight: 600,
    widthFraction: 0.7,
  })
  return {
    format: 'certinova.design',
    v: 1,
    page: { width: page.width, height: page.height, background },
    fields: [NAME_FIELD],
    elements: [name],
  }
}

/** The next free field key and label: "field2" / "Field 2". */
export function nextField(doc: DesignDocument): Field {
  const keys = new Set(doc.fields.map((field) => field.key))
  for (let n = doc.fields.length + 1; ; n++) {
    const key = `field${n}`
    if (!keys.has(key)) return { key, label: `Field ${n}`, sample: `Sample ${n}` }
  }
}

export type ElementKind = Element['type']
