import { RenderError, RenderErrorCode } from '../../errors.ts'
import { MAX_FONT_WEIGHT, MIN_FONT_WEIGHT } from '../limits.ts'
import { isFontFamily } from '../refs.ts'
import type { FontRef } from '../types.ts'
import { ObjectReader } from './reader.ts'

const KEYS = ['family', 'weight', 'italic'] as const

export function parseFontRef(value: unknown, path: string): FontRef {
  const font = ObjectReader.of(value, path, KEYS)
  return { family: readFamily(font), weight: readWeight(font), italic: font.boolean('italic') }
}

export function parsePartialFontRef(value: unknown, path: string): Partial<FontRef> {
  const font = ObjectReader.of(value, path, KEYS)
  const family = font.optional('family', () => readFamily(font))
  const weight = font.optional('weight', () => readWeight(font))
  const italic = font.optional('italic', (key) => font.boolean(key))
  return {
    ...(family !== undefined && { family }),
    ...(weight !== undefined && { weight }),
    ...(italic !== undefined && { italic }),
  }
}

function readFamily(font: ObjectReader): string {
  const family = font.raw('family')
  if (!isFontFamily(family)) {
    throw new RenderError(
      RenderErrorCode.DesignInvalidFont,
      'expected "bundled:<id>" or "asset:<sha256>"',
      font.at('family'),
    )
  }
  return family
}

function readWeight(font: ObjectReader): number {
  return font.number('weight', { min: MIN_FONT_WEIGHT, max: MAX_FONT_WEIGHT })
}
