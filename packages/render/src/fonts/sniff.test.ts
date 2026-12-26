import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { checkFontData } from './sniff.ts'

const header = (magic: string) =>
  new Uint8Array([...magic].map((c) => c.charCodeAt(0)).concat(Array(60).fill(0)))

describe('checkFontData', () => {
  it('accepts a TrueType font', async () => {
    const data = new Uint8Array(
      await readFile(new URL('../../../fonts/files/mukta/mukta-regular.ttf', import.meta.url)),
    )
    expect(checkFontData(data)).toEqual({ ok: true, flavor: 'truetype' })
  })

  it('rejects WOFF, WOFF2, collections, junk and truncated files', () => {
    expect(checkFontData(header('wOFF'))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('WOFF'),
    })
    expect(checkFontData(header('wOF2'))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('WOFF'),
    })
    expect(checkFontData(header('ttcf'))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('TTC'),
    })
    expect(checkFontData(header('%PDF'))).toMatchObject({ ok: false })
    expect(checkFontData(new Uint8Array(4))).toMatchObject({ ok: false })
  })

  it('rejects a font without the tables shaping needs', () => {
    const data = header('OTTO')
    new DataView(data.buffer).setUint16(4, 1)
    data.set(
      [...'CFF '].map((c) => c.charCodeAt(0)),
      12,
    )
    expect(checkFontData(data)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('missing tables'),
    })
  })
})
