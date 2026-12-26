import { RenderError, RenderErrorCode } from '../../errors.ts'
import { contrastRatio, relativeLuminance } from '../color.ts'
import { MAX_ELEMENTS, MAX_ID_LENGTH, MAX_LABEL_LENGTH, MIN_QR_CONTRAST } from '../limits.ts'
import type {
  Base,
  Element,
  ImageElement,
  PhotoElement,
  QrElement,
  TextElement,
  TextStyle,
} from '../types.ts'
import type { ParseContext } from './context.ts'
import { parseFontRef } from './font.ts'
import { readAsset, readColor } from './primitives.ts'
import { ObjectReader, invalid, pathOf, readArray } from './reader.ts'
import { parseRuns } from './runs.ts'

const BASE_KEYS = [
  'id',
  'name',
  'type',
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'opacity',
  'locked',
  'hidden',
  'group',
] as const

const TYPE_KEYS = {
  text: ['runs', 'style', 'align', 'valign', 'fit', 'minSize', 'maxLines', 'lang'],
  qr: ['kind', 'runs', 'dark', 'light'],
  image: ['asset', 'fit'],
  photo: ['field', 'fit', 'radius'],
} as const

type ElementType = keyof typeof TYPE_KEYS

export function parseElements(value: unknown, path: string, context: ParseContext): Element[] {
  return readArray(value, path, MAX_ELEMENTS).map((item, index) =>
    parseElement(item, pathOf(path, index), context),
  )
}

function parseElement(value: unknown, path: string, context: ParseContext): Element {
  const type = ObjectReader.of(value, path, [
    ...BASE_KEYS,
    ...Object.values(TYPE_KEYS).flat(),
  ]).oneOf('type', Object.keys(TYPE_KEYS) as ElementType[])
  const element = ObjectReader.of(value, path, [...BASE_KEYS, ...TYPE_KEYS[type]])
  const base = parseBase(element, context)
  switch (type) {
    case 'text':
      return parseText(element, base, context)
    case 'qr':
      return parseQr(element, base, context)
    case 'image':
      return parseImage(element, base)
    case 'photo':
      return parsePhoto(element, base, context)
  }
}

function parseBase(element: ObjectReader, context: ParseContext): Base {
  const id = element.string('id', { minLength: 1, maxLength: MAX_ID_LENGTH })
  if (context.elementIds.has(id)) {
    throw new RenderError(
      RenderErrorCode.DesignDuplicateId,
      `element id "${id}" is used twice`,
      element.at('id'),
    )
  }
  context.elementIds.add(id)
  const group = element.optional('group', (key) =>
    element.string(key, { minLength: 1, maxLength: MAX_ID_LENGTH }),
  )
  return {
    id,
    name: element.string('name', { maxLength: MAX_LABEL_LENGTH }),
    x: element.number('x'),
    y: element.number('y'),
    width: element.number('width', { min: 0, exclusiveMin: true }),
    height: element.number('height', { min: 0, exclusiveMin: true }),
    rotation: element.number('rotation'),
    opacity: element.number('opacity', { min: 0, max: 1 }),
    locked: element.boolean('locked'),
    hidden: element.boolean('hidden'),
    ...(group !== undefined && { group }),
  }
}

function parseText(element: ObjectReader, base: Base, context: ParseContext): TextElement {
  const style = parseTextStyle(element.raw('style'), element.at('style'))
  const fit = element.oneOf('fit', ['none', 'shrink', 'wrap', 'wrap-shrink'])
  const minSize = element.number('minSize', { min: 0, exclusiveMin: true, max: style.size })
  const maxLines = element.optional('maxLines', (key) =>
    element.number(key, { min: 1, integer: true }),
  )
  if (maxLines !== undefined && fit !== 'wrap' && fit !== 'wrap-shrink') {
    throw invalid(element.at('maxLines'), 'maxLines is only for wrap and wrap-shrink')
  }
  return {
    ...base,
    type: 'text',
    runs: parseRuns(element.raw('runs'), element.at('runs'), context),
    style,
    align: element.oneOf('align', ['left', 'center', 'right']),
    valign: element.oneOf('valign', ['top', 'middle', 'bottom']),
    fit,
    minSize,
    ...(maxLines !== undefined && { maxLines }),
    lang: element.oneOf('lang', ['en', 'hi', 'mr']),
  }
}

function parseTextStyle(value: unknown, path: string): TextStyle {
  const style = ObjectReader.of(value, path, [
    'font',
    'size',
    'color',
    'lineHeight',
    'letterSpacing',
    'transform',
  ])
  return {
    font: parseFontRef(style.raw('font'), style.at('font')),
    size: style.number('size', { min: 0, exclusiveMin: true }),
    color: readColor(style, 'color'),
    lineHeight: style.number('lineHeight', { min: 0, exclusiveMin: true }),
    letterSpacing: style.number('letterSpacing'),
    transform: style.oneOf('transform', ['none', 'upper', 'lower', 'title']),
  }
}

function parseQr(element: ObjectReader, base: Base, context: ParseContext): QrElement {
  if (Math.abs(base.width - base.height) > 1e-6) {
    throw new RenderError(
      RenderErrorCode.DesignQrNotSquare,
      `a QR box must be square, got ${base.width} x ${base.height}`,
      element.path,
    )
  }
  const kind = element.oneOf('kind', ['verify', 'plain'])
  if (kind === 'verify' && element.has('runs')) {
    throw invalid(element.at('runs'), 'runs are only for plain QR codes')
  }
  const dark = readColor(element, 'dark')
  const lightValue = element.raw('light')
  const light = lightValue === null ? null : readColor(element, 'light')
  checkQrContrast(dark, light, element.at('dark'))
  if (kind === 'plain') {
    const runs = parseRuns(element.raw('runs'), element.at('runs'), context)
    return { ...base, type: 'qr', kind, runs, dark, light }
  }
  return { ...base, type: 'qr', kind, dark, light }
}

// Readers expect dark modules on a light ground, so the dark colour must also be the darker one.
function checkQrContrast(dark: string, light: string | null, path: string): void {
  const ground = light ?? '#FFFFFF'
  const ratio = contrastRatio(dark, ground)
  if (ratio < MIN_QR_CONTRAST || relativeLuminance(dark) >= relativeLuminance(ground)) {
    throw new RenderError(
      RenderErrorCode.DesignQrLowContrast,
      `dark ${dark} on ${ground} has contrast ${ratio.toFixed(2)}:1, at least ${MIN_QR_CONTRAST}:1 with a darker dark colour is needed`,
      path,
    )
  }
}

function parseImage(element: ObjectReader, base: Base): ImageElement {
  return {
    ...base,
    type: 'image',
    asset: readAsset(element, 'asset'),
    fit: element.oneOf('fit', ['contain', 'cover', 'stretch']),
  }
}

function parsePhoto(element: ObjectReader, base: Base, context: ParseContext): PhotoElement {
  const field = element.string('field')
  if (!context.fieldKeys.has(field)) {
    throw new RenderError(
      RenderErrorCode.DesignUnknownField,
      `no field with key "${field}"`,
      element.at('field'),
    )
  }
  return {
    ...base,
    type: 'photo',
    field,
    fit: element.oneOf('fit', ['contain', 'cover']),
    radius: element.number('radius', { min: 0 }),
  }
}
