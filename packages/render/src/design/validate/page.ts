import type { Background, Page } from '../types.ts'
import { MAX_PAGE_SIDE, MIN_PAGE_SIDE } from '../limits.ts'
import { readAsset, readColor } from './primitives.ts'
import { ObjectReader, invalid } from './reader.ts'

export function parsePage(value: unknown, path: string): Page {
  const page = ObjectReader.of(value, path, ['width', 'height', 'background'])
  const side = { min: MIN_PAGE_SIDE, max: MAX_PAGE_SIDE }
  return {
    width: page.number('width', side),
    height: page.number('height', side),
    background: parseBackground(page.raw('background'), page.at('background')),
  }
}

function parseBackground(value: unknown, path: string): Background {
  const kind = ObjectReader.of(value, path, ['kind', 'color', 'asset', 'fit', 'page']).oneOf(
    'kind',
    ['color', 'image', 'pdf'],
  )
  switch (kind) {
    case 'color': {
      const bg = ObjectReader.of(value, path, ['kind', 'color'])
      return { kind, color: readColor(bg, 'color') }
    }
    case 'image': {
      const bg = ObjectReader.of(value, path, ['kind', 'asset', 'fit'])
      return {
        kind,
        asset: readAsset(bg, 'asset'),
        fit: bg.oneOf('fit', ['cover', 'contain', 'stretch']),
      }
    }
    case 'pdf': {
      const bg = ObjectReader.of(value, path, ['kind', 'asset', 'page'])
      return {
        kind,
        asset: readAsset(bg, 'asset'),
        page: bg.number('page', { min: 0, integer: true }),
      }
    }
    default:
      throw invalid(path, 'unknown background kind')
  }
}
