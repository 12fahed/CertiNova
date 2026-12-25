import { describe, expect, it } from 'vitest'
import { base64UrlDecode, base64UrlEncode } from './base64url.ts'
import { utf8Encode } from './bytes.ts'
import { RecordError } from './errors.ts'

describe('base64url', () => {
  it.each([
    ['', ''],
    ['f', 'Zg'],
    ['fo', 'Zm8'],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg'],
    ['fooba', 'Zm9vYmE'],
    ['foobar', 'Zm9vYmFy'],
  ])('encodes RFC 4648 vector %j', (text, encoded) => {
    expect(base64UrlEncode(utf8Encode(text))).toBe(encoded)
    expect(base64UrlDecode(encoded)).toEqual(utf8Encode(text))
  })

  it('uses the URL-safe alphabet', () => {
    expect(base64UrlEncode(Uint8Array.of(0xfb, 0xff, 0xbf))).toBe('-_-_')
  })

  it('round-trips every length up to 70', () => {
    for (let length = 0; length <= 70; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + length) & 0xff)
      expect(base64UrlDecode(base64UrlEncode(bytes))).toEqual(bytes)
    }
  })

  it.each(['Zg==', 'Zm9v+', 'Zm/v', 'Z', 'Zh', 'Zm9', 'Zm 9v', 'Zm9vé'])('rejects %j', (text) => {
    expect(() => base64UrlDecode(text)).toThrow(RecordError)
  })
})
