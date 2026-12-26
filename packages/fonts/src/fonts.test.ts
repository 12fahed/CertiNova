import { readdir, stat } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { BUNDLED_FAMILIES, SCRIPT_FALLBACKS, getBundledFamily } from './manifest.ts'
import { matchFont } from './match.ts'
import { readFontFile } from './node.ts'
import { createFontSource } from './source.ts'
import { bundledFontPaths, fontFileUrl } from './urls.ts'

const files = BUNDLED_FAMILIES.flatMap((family) => family.files)
const filesDir = new URL('../files/', import.meta.url)

/** Reads what the manifest claims about a file from its sfnt tables. */
function describeFont(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const tag = (at: number) => String.fromCharCode(...data.subarray(at, at + 4))
  const tables = new Map<string, number>()
  for (let i = 0; i < view.getUint16(4); i++) {
    tables.set(tag(12 + i * 16), view.getUint32(12 + i * 16 + 8))
  }
  const os2 = tables.get('OS/2')!
  let wght: { min: number; max: number } | undefined
  const fvar = tables.get('fvar')
  if (fvar !== undefined) {
    const size = view.getUint16(fvar + 10)
    for (let i = 0; i < view.getUint16(fvar + 8); i++) {
      const axis = fvar + view.getUint16(fvar + 4) + i * size
      if (tag(axis) === 'wght') {
        wght = { min: view.getInt32(axis + 4) / 65536, max: view.getInt32(axis + 12) / 65536 }
      }
    }
  }
  return {
    truetype: tables.has('glyf'),
    weightClass: view.getUint16(os2 + 4),
    italic: (view.getUint16(os2 + 62) & 1) === 1,
    wght,
    maps: (codePoint: number) => glyphId(view, tables.get('cmap')!, codePoint) !== 0,
  }
}

function glyphId(view: DataView, cmap: number, codePoint: number): number {
  for (let i = 0; i < view.getUint16(cmap + 2); i++) {
    const sub = cmap + view.getUint32(cmap + 4 + i * 8 + 4)
    const format = view.getUint16(sub)
    if (format === 12) {
      for (let g = 0; g < view.getUint32(sub + 12); g++) {
        const at = sub + 16 + g * 12
        const start = view.getUint32(at)
        if (codePoint >= start && codePoint <= view.getUint32(at + 4)) {
          return view.getUint32(at + 8) + codePoint - start
        }
      }
      return 0
    }
    if (format === 4) {
      const segments = view.getUint16(sub + 6) / 2
      const ends = sub + 14
      const starts = ends + segments * 2 + 2
      const deltas = starts + segments * 2
      const offsets = deltas + segments * 2
      for (let s = 0; s < segments; s++) {
        const start = view.getUint16(starts + s * 2)
        if (codePoint > view.getUint16(ends + s * 2) || codePoint < start) continue
        const delta = view.getUint16(deltas + s * 2)
        const offset = view.getUint16(offsets + s * 2)
        if (offset === 0) return (codePoint + delta) & 0xffff
        const glyph = view.getUint16(offsets + s * 2 + offset + (codePoint - start) * 2)
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff
      }
      return 0
    }
  }
  return 0
}

describe('manifest', () => {
  it('lists every file on disk with its exact size, and a URL for each', async () => {
    for (const file of files) {
      expect((await stat(fontFileUrl(file))).size, file.path).toBe(file.bytes)
    }
    const onDisk = (await readdir(filesDir, { recursive: true })).filter((p) => p.endsWith('.ttf'))
    expect([...onDisk].sort()).toEqual(files.map((file) => file.path).sort())
    expect(bundledFontPaths().sort()).toEqual(files.map((file) => file.path).sort())
  })

  it('has unique ids, an OFL text per family and the script fallbacks', async () => {
    expect(new Set(BUNDLED_FAMILIES.map((family) => family.id)).size).toBe(BUNDLED_FAMILIES.length)
    for (const family of BUNDLED_FAMILIES) {
      expect(family.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect((await stat(new URL(family.licenseFile, filesDir))).size).toBeGreaterThan(4000)
    }
    expect(getBundledFamily(SCRIPT_FALLBACKS.latn)?.scripts).toContain('latn')
    expect(getBundledFamily(SCRIPT_FALLBACKS.deva)?.scripts).toContain('deva')
  })

  it('matches each font: TrueType outlines, weights, slant and scripts', async () => {
    for (const family of BUNDLED_FAMILIES) {
      for (const file of family.files) {
        const font = describeFont(await readFontFile(file))
        expect(font.truetype, file.path).toBe(true)
        expect(font.italic, file.path).toBe(file.italic)
        if (file.variable) expect(font.wght, file.path).toEqual(file.weight)
        else expect([font.wght, font.weightClass], file.path).toEqual([undefined, file.weight.min])
        expect(font.maps(0x41), file.path).toBe(family.scripts.includes('latn'))
        expect(font.maps(0x915), file.path).toBe(family.scripts.includes('deva'))
      }
    }
  })

  it('has at least six Devanagari families and stays under 18 MB in total', () => {
    expect(
      BUNDLED_FAMILIES.filter((family) => family.scripts.includes('deva')).length,
    ).toBeGreaterThanOrEqual(6)
    expect(files.reduce((sum, file) => sum + file.bytes, 0)).toBeLessThan(18_000_000)
  })
})

describe('matchFont', () => {
  it('clamps the weight of a variable file', () => {
    expect(matchFont({ family: 'eb-garamond', weight: 900, italic: false })).toMatchObject({
      file: { path: 'eb-garamond/eb-garamond.ttf' },
      weight: 800,
      italicMatched: true,
    })
  })

  it('picks the nearest static weight', () => {
    const pick = (weight: number) =>
      matchFont({ family: 'mukta', weight, italic: false })?.file.path
    expect(pick(300)).toBe('mukta/mukta-regular.ttf')
    expect(pick(500)).toBe('mukta/mukta-regular.ttf')
    expect(pick(600)).toBe('mukta/mukta-bold.ttf')
    expect(pick(550)).toBe('mukta/mukta-bold.ttf')
    const poppins = (weight: number) =>
      matchFont({ family: 'poppins', weight, italic: false })?.file.path
    expect(poppins(500)).toBe('poppins/poppins-regular.ttf')
    expect(poppins(620)).toBe('poppins/poppins-semibold.ttf')
    expect(poppins(650)).toBe('poppins/poppins-bold.ttf')
    expect(poppins(900)).toBe('poppins/poppins-bold.ttf')
  })

  it('prefers the italic file and flags a missing italic', () => {
    expect(matchFont({ family: 'playfair-display', weight: 400, italic: true })).toMatchObject({
      file: { path: 'playfair-display/playfair-display-italic.ttf' },
      italicMatched: true,
    })
    expect(matchFont({ family: 'inter', weight: 400, italic: true })).toMatchObject({
      file: { path: 'inter/inter.ttf' },
      italicMatched: false,
    })
  })

  it('returns undefined for unknown families', () => {
    expect(matchFont({ family: 'comic-sans', weight: 400, italic: false })).toBeUndefined()
  })
})

describe('createFontSource', () => {
  it('reads nothing until asked, then each file once', async () => {
    const read = vi.fn(readFontFile)
    const source = createFontSource(read)
    expect(read).not.toHaveBeenCalled()
    const [a, b] = await Promise.all([
      source.load({ family: 'inter', weight: 400, italic: false }),
      source.load({ family: 'inter', weight: 700, italic: false }),
    ])
    expect(read).toHaveBeenCalledTimes(1)
    expect(a?.key).toBe('bundled:inter/inter.ttf')
    expect(b?.weight).toBe(700)
    expect(a?.data).toBe(b?.data)
    expect(a?.data.byteLength).toBe(876576)
    expect(await source.load({ family: 'nope', weight: 400, italic: false })).toBeUndefined()
  })

  it('retries a file after a failed read', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(new Uint8Array(1))
    const source = createFontSource(read)
    const request = { family: 'inter', weight: 400, italic: false }
    await expect(source.load(request)).rejects.toThrow('offline')
    expect((await source.load(request))?.data).toHaveLength(1)
  })
})
