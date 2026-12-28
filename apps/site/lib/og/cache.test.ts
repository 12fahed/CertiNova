import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ensureOgImage, fingerprintOf, ogCacheKey, type OgCard } from './cache.ts'

const card: OgCard = {
  eyebrow: 'Docs',
  title: 'Teams',
  description: 'Work together.',
  host: 'certinova.example',
}

describe('ogCacheKey', () => {
  it('is stable for the same card and renderer', () => {
    expect(ogCacheKey(card, 'r1')).toBe(ogCacheKey({ ...card }, 'r1'))
    expect(ogCacheKey(card, 'r1')).toMatch(/^[0-9a-f]{16}$/)
  })

  it.each<[string, Partial<OgCard>]>([
    ['title', { title: 'Teams and roles' }],
    ['description', { description: 'Work together online.' }],
    ['eyebrow', { eyebrow: 'Privacy' }],
    ['host', { host: 'other.example' }],
  ])('changes with the %s', (_field, change) => {
    expect(ogCacheKey({ ...card, ...change }, 'r1')).not.toBe(ogCacheKey(card, 'r1'))
  })

  it('changes with the renderer fingerprint', () => {
    expect(ogCacheKey(card, 'r2')).not.toBe(ogCacheKey(card, 'r1'))
  })

  it('does not mix up fields that join to the same text', () => {
    const a = ogCacheKey({ ...card, eyebrow: 'ab', title: 'c' }, 'r1')
    const b = ogCacheKey({ ...card, eyebrow: 'a', title: 'bc' }, 'r1')
    expect(a).not.toBe(b)
  })
})

describe('fingerprintOf', () => {
  it('depends on every part and their order', () => {
    const a = fingerprintOf(['code', new Uint8Array([1, 2])])
    expect(fingerprintOf(['code', new Uint8Array([1, 2])])).toBe(a)
    expect(fingerprintOf(['code', new Uint8Array([1, 3])])).not.toBe(a)
    expect(fingerprintOf([new Uint8Array([1, 2]), 'code'])).not.toBe(a)
  })
})

describe('ensureOgImage', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('renders on a miss and reuses the cached file after that', async () => {
    dir = mkdtempSync(join(tmpdir(), 'certinova-og-'))
    const cacheDir = join(dir, 'cache')
    const render = vi.fn(() => new Uint8Array([137, 80, 78, 71]))
    const first = await ensureOgImage({
      key: 'k1',
      cacheDir,
      outFile: join(dir, 'out/a.png'),
      render,
    })
    const second = await ensureOgImage({
      key: 'k1',
      cacheDir,
      outFile: join(dir, 'out2/a.png'),
      render,
    })
    expect([first, second]).toEqual(['rendered', 'cached'])
    expect(render).toHaveBeenCalledTimes(1)
    expect([...readFileSync(join(dir, 'out2/a.png'))]).toEqual([137, 80, 78, 71])
    expect(existsSync(join(cacheDir, 'k1.png'))).toBe(true)
  })

  it('leaves no cache entry when rendering fails', async () => {
    dir = mkdtempSync(join(tmpdir(), 'certinova-og-'))
    const cacheDir = join(dir, 'cache')
    await expect(
      ensureOgImage({
        key: 'k2',
        cacheDir,
        outFile: join(dir, 'b.png'),
        render: () => {
          throw new Error('no fonts')
        },
      }),
    ).rejects.toThrow('no fonts')
    expect(existsSync(join(cacheDir, 'k2.png'))).toBe(false)
  })
})
