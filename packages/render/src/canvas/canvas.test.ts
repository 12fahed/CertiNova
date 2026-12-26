import { describe, expect, it } from 'vitest'
import { GenerationalCache } from './cache.ts'
import { GlyphPathCache } from './glyph-cache.ts'
import { isAxisAligned, multiply } from './matrix.ts'
import { MAX_TEMPLATE_PIXELS, rasterSize, scaleBucket } from './pdf-raster.ts'
import { moduleRuns } from './qr.ts'
import { prepareResources, templateKey, type ResourceLoaders } from './resources.ts'
import { imageOp, scene } from './testing/scenes.ts'

describe('GenerationalCache', () => {
  it('keeps recently used entries and evicts the oldest generation', () => {
    const evicted: string[] = []
    const cache = new GenerationalCache<string, number>(2, (_, key) => evicted.push(key))
    cache.set('a', 1)
    cache.set('b', 2) // young full: a, b become old
    cache.set('c', 3)
    expect(cache.get('a')).toBe(1) // promoted: young = c, a → full, old b dropped
    expect(evicted).toEqual(['b'])
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('c')).toBe(3)
    expect(cache.size).toBe(2)
  })
})

describe('GlyphPathCache', () => {
  const create = (d: string) => ({ d }) as unknown as Path2D

  it('creates one path per font and glyph, null for empty outlines', () => {
    const cache = new GlyphPathCache(16, create)
    const outlines = { 1: 'M0 0L1 1Z', 2: '' }
    const first = cache.get('f', 1, outlines)
    expect(cache.get('f', 1, outlines)).toBe(first)
    expect(cache.get('g', 1, outlines)).not.toBe(first)
    expect(cache.get('f', 2, outlines)).toBeNull()
    expect(cache.get('f', 3, outlines)).toBeUndefined()
    expect(cache.stats()).toEqual({ hits: 1, misses: 3, size: 3 })
  })
})

describe('matrix', () => {
  it('applies the inner matrix first', () => {
    expect(multiply([2, 0, 0, 2, 10, 0], [1, 0, 0, 1, 5, 5])).toEqual([2, 0, 0, 2, 20, 10])
  })

  it('detects axis-aligned matrices, quarter turns included', () => {
    expect(isAxisAligned([2, 0, 0, 2, 3, 4])).toBe(true)
    expect(isAxisAligned([0, 1, -1, 0, 0, 0])).toBe(true)
    expect(isAxisAligned([0.7, 0.7, -0.7, 0.7, 0, 0])).toBe(false)
  })
})

describe('moduleRuns', () => {
  it('merges horizontal runs of dark modules', () => {
    expect(moduleRuns(['1101', '0111'])).toEqual([
      { row: 0, col: 0, length: 2 },
      { row: 0, col: 3, length: 1 },
      { row: 1, col: 1, length: 3 },
    ])
  })
})

describe('template raster size', () => {
  it('buckets scales in steps of √2', () => {
    expect([0.1, 1, 1.2, 1.5, 2, 2.5, 300 / 72].map(scaleBucket)).toEqual([
      0.25, 1, 1.414214, 2, 2, 2.828427, 5.656854,
    ])
  })

  it('caps the pixel count', () => {
    const a4 = { x: 0, y: 0, width: 841.89, height: 595.28 }
    expect(rasterSize(a4, 2, MAX_TEMPLATE_PIXELS)).toEqual({ width: 1684, height: 1191 })
    const capped = rasterSize(a4, 8, MAX_TEMPLATE_PIXELS)
    expect(capped.width * capped.height).toBeLessThanOrEqual(MAX_TEMPLATE_PIXELS)
    expect(capped.width / capped.height).toBeCloseTo(841.89 / 595.28, 2)
  })
})

describe('prepareResources', () => {
  const bitmap = {} as ImageBitmap
  const src = { x: 0, y: 0, width: 1, height: 1 }

  it('loads each image once and lists failures', async () => {
    const asked: string[] = []
    const loaders: ResourceLoaders = {
      async image(key) {
        asked.push(key)
        if (key === 'bad') throw new Error('decode failed')
        return key === 'ok' ? bitmap : undefined
      },
    }
    const target = scene(
      [imageOp('ok', src, src), imageOp('ok', src, src), imageOp('bad', src, src)],
      {
        kind: 'image',
        asset: 'gone',
        src,
        dest: src,
      },
    )
    const prepared = await prepareResources(target, loaders)
    expect(asked.sort()).toEqual(['bad', 'gone', 'ok'])
    expect(prepared.images.get('ok')).toBe(bitmap)
    expect(prepared.missing).toEqual(['bad', 'gone'])
  })

  it('asks for a template at the given scale', async () => {
    const calls: unknown[] = []
    const loaders: ResourceLoaders = {
      image: async () => undefined,
      async template(background, scale) {
        calls.push([background.asset, scale])
        return bitmap
      },
    }
    const dest = { x: 0, y: 0, width: 200, height: 100 }
    const prepared = await prepareResources(
      scene([], { kind: 'pdf', asset: 'tpl', page: 2, dest }),
      loaders,
      3,
    )
    expect(calls).toEqual([['tpl', 3]])
    expect(prepared.templates.get(templateKey('tpl', 2))).toBe(bitmap)
  })

  it('reports a template as missing without a template loader', async () => {
    const dest = { x: 0, y: 0, width: 200, height: 100 }
    const prepared = await prepareResources(
      scene([], { kind: 'pdf', asset: 'tpl', page: 0, dest }),
      { image: async () => undefined },
    )
    expect(prepared.missing).toEqual(['tpl'])
  })
})
