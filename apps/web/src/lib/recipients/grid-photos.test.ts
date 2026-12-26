import { describe, expect, it, vi } from 'vitest'
import { between, keyMove, moveCell, typedCharacter } from './grid-nav.ts'
import { createPhotoResolver, photoAssetKey, photoIdOf } from './photo-source.ts'
import { createPhotoUrls } from './photo-urls.ts'

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
})

describe('grid navigation', () => {
  const size = { rows: 5, cols: 3 }

  it('moves within the grid and stops at the edges', () => {
    expect(moveCell({ pos: 0, col: 0 }, 'up', size)).toEqual({ pos: 0, col: 0 })
    expect(moveCell({ pos: 0, col: 0 }, 'down', size)).toEqual({ pos: 1, col: 0 })
    expect(moveCell({ pos: 4, col: 2 }, 'right', size)).toEqual({ pos: 4, col: 2 })
    expect(moveCell({ pos: 2, col: 1 }, 'home', size)).toEqual({ pos: 2, col: 0 })
    expect(moveCell({ pos: 2, col: 1 }, 'last', size)).toEqual({ pos: 4, col: 1 })
    expect(moveCell({ pos: 2, col: 1 }, 'page-down', size, 10)).toEqual({ pos: 4, col: 1 })
  })

  it('tabs to the next row and back', () => {
    expect(moveCell({ pos: 0, col: 2 }, 'next', size)).toEqual({ pos: 1, col: 0 })
    expect(moveCell({ pos: 1, col: 0 }, 'prev', size)).toEqual({ pos: 0, col: 2 })
    expect(moveCell({ pos: 4, col: 2 }, 'next', size)).toEqual({ pos: 4, col: 2 })
  })

  it('reads keys', () => {
    expect(keyMove(key('ArrowDown'))).toBe('down')
    expect(keyMove(key('ArrowDown', { ctrlKey: true }))).toBe('last')
    expect(keyMove(key('Home', { metaKey: true }))).toBe('first')
    expect(keyMove(key('a'))).toBeNull()
    expect(typedCharacter(key('é'))).toBe('é')
    expect(typedCharacter(key('c', { ctrlKey: true }))).toBeNull()
    expect(typedCharacter(key('Enter'))).toBeNull()
    expect(between(5, 2)).toEqual([2, 3, 4, 5])
  })
})

describe('photo resolver', () => {
  const photos = [
    { id: 'p1', fileName: 'Priya.png', width: 300, height: 400, sha256: 'aa' },
    { id: 'p2', fileName: 'ravi.jpg', width: 10, height: 20, sha256: 'bb' },
  ]

  it('finds photos by file name or name without extension', () => {
    const resolve = createPhotoResolver(photos)
    expect(resolve('priya')).toEqual({ asset: 'photo:p1:aa', width: 300, height: 400 })
    expect(resolve('photos/RAVI.JPG')).toEqual({ asset: 'photo:p2:bb', width: 10, height: 20 })
    expect(resolve('nobody.png')).toBeUndefined()
  })

  it('keys assets by photo and hash', () => {
    expect(photoAssetKey({ id: 'p1', sha256: 'aa' })).toBe('photo:p1:aa')
    expect(photoIdOf('photo:p1:aa')).toBe('p1')
    expect(photoIdOf('deadbeef')).toBeNull()
  })
})

describe('photo URLs', () => {
  it('shares a URL between holders and revokes idle ones beyond the cache', async () => {
    const revoked: string[] = []
    let made = 0
    const load = vi.fn(async (k: string) => (k === 'missing' ? null : new Blob([k])))
    const urls = createPhotoUrls({
      load,
      keepIdle: 1,
      createUrl: () => `blob:${++made}`,
      revokeUrl: (url) => void revoked.push(url),
    })
    expect(await urls.acquire('a')).toBe('blob:1')
    expect(await urls.acquire('a')).toBe('blob:1')
    expect(load).toHaveBeenCalledTimes(1)
    expect(await urls.acquire('missing')).toBeNull()
    urls.release('a')
    urls.release('a')
    expect(await urls.acquire('b')).toBe('blob:2')
    urls.release('b')
    await Promise.resolve()
    await Promise.resolve()
    expect(revoked).toEqual(['blob:1'])
    urls.clear()
    await Promise.resolve()
    await Promise.resolve()
    expect(revoked).toEqual(['blob:1', 'blob:2'])
  })
})
