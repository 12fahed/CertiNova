import { describe, expect, it } from 'vitest'
import { parseShortId, shortId, shortIdMatches } from './short-id.ts'

describe('short ID', () => {
  it('encodes the first 5 bytes as Crockford base32', () => {
    expect(shortId(Uint8Array.of(0, 0, 0, 0, 0, 9, 9))).toBe('0000-0000')
    expect(shortId(Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0xff))).toBe('ZZZZ-ZZZZ')
    expect(shortId(Uint8Array.of(0x00, 0x44, 0x32, 0x14, 0xc7))).toBe('0123-4567')
    expect(shortId(Uint8Array.of(0x8c, 0x8b, 0x4d, 0x0d, 0x0c))).toBe('HJ5M-T38C')
  })

  it('normalises user input', () => {
    expect(parseShortId('hj5m t38c')).toEqual({ ok: true, value: 'HJ5M-T38C' })
    expect(parseShortId('OIl0-0000')).toEqual({ ok: true, value: '0110-0000' })
    expect(parseShortId('HJ5MT38C')).toEqual({ ok: true, value: 'HJ5M-T38C' })
  })

  it.each(['HJ5M-T38', 'HJ5M-T38CC', 'UUUU-UUUU', '', 'HJ5M_T38C'])('rejects %j', (input) => {
    expect(parseShortId(input)).toMatchObject({ ok: false, code: 'short_id_invalid' })
  })

  it('matches an ID against typed input', () => {
    const id = Uint8Array.of(0x8c, 0x8b, 0x4d, 0x0d, 0x0c, 1, 2, 3)
    expect(shortIdMatches(id, 'hj5m-t38c')).toBe(true)
    expect(shortIdMatches(id, 'hj5m-t38d')).toBe(false)
  })
})
