import { describe, expect, it } from 'vitest'
import { fromHex, toHex } from './bytes.ts'
import { decodeCbor, encodeCbor, type CborValue } from './cbor.ts'
import { RecordError } from './errors.ts'

const decodeError = (hex: string) => {
  try {
    decodeCbor(fromHex(hex))
  } catch (error) {
    if (error instanceof RecordError) return error.code
    throw error
  }
  return 'ok'
}

describe('encodeCbor', () => {
  it.each([
    [0, '00'],
    [23, '17'],
    [24, '1818'],
    [255, '18ff'],
    [256, '190100'],
    [65535, '19ffff'],
    [65536, '1a00010000'],
    [2 ** 32 - 1, '1affffffff'],
    [2 ** 32, '1b0000000100000000'],
    [Number.MAX_SAFE_INTEGER, '1b001fffffffffffff'],
  ])('encodes uint %d in shortest form', (value, hex) => {
    expect(toHex(encodeCbor(value))).toBe(hex)
  })

  it('encodes text and bytes', () => {
    expect(toHex(encodeCbor(''))).toBe('60')
    expect(toHex(encodeCbor('IETF'))).toBe('6449455446')
    expect(toHex(encodeCbor('ü'))).toBe('62c3bc')
    expect(toHex(encodeCbor(Uint8Array.of(1, 2, 3, 4)))).toBe('4401020304')
    expect(toHex(encodeCbor('a'.repeat(24)))).toBe(`7818${'61'.repeat(24)}`)
  })

  it('sorts map keys by encoded bytes: shorter first, then bytewise', () => {
    const map = new Map<string, CborValue>([
      ['id', 1],
      ['z', 2],
      ['a', 3],
      ['aa', 4],
    ])
    expect(toHex(encodeCbor(map))).toBe('a4616103617a026261610462696401')
  })

  it('rejects values outside the subset', () => {
    expect(() => encodeCbor(-1)).toThrow(RecordError)
    expect(() => encodeCbor(1.5)).toThrow(RecordError)
    expect(() => encodeCbor(2 ** 53)).toThrow(RecordError)
    expect(() => encodeCbor('\ud800')).toThrow(RecordError)
    expect(() => encodeCbor(true as unknown as CborValue)).toThrow(RecordError)
  })
})

describe('decodeCbor', () => {
  it('round-trips nested maps', () => {
    const value = new Map<string, CborValue>([
      ['n', 'Zoë'],
      ['b', Uint8Array.of(0, 255)],
      ['f', new Map([['x', 'y']])],
      ['t', 70000],
    ])
    const bytes = encodeCbor(value)
    expect(decodeCbor(bytes)).toEqual(value)
    expect(encodeCbor(decodeCbor(bytes))).toEqual(bytes)
  })

  it('keeps a leading byte order mark in text', () => {
    expect(decodeCbor(fromHex('63efbbbf'))).toBe('\ufeff')
  })

  it.each([
    ['', 'cbor_truncated'],
    ['19ff', 'cbor_truncated'],
    ['a1', 'cbor_truncated'],
    ['ba00010000', 'cbor_truncated'],
    ['0000', 'cbor_trailing_bytes'],
    ['1817', 'cbor_non_canonical'],
    ['1900ff', 'cbor_non_canonical'],
    ['1a0000ffff', 'cbor_non_canonical'],
    ['1b00000000ffffffff', 'cbor_non_canonical'],
    ['5801ff', 'cbor_non_canonical'],
    ['b800', 'cbor_non_canonical'],
    ['1b0020000000000000', 'cbor_int_out_of_range'],
    ['5f41ff', 'cbor_indefinite_length'],
    ['7f6161ff', 'cbor_indefinite_length'],
    ['bf616101ff', 'cbor_indefinite_length'],
    ['1c', 'cbor_malformed'],
    ['20', 'cbor_unsupported_type'],
    ['80', 'cbor_unsupported_type'],
    ['c100', 'cbor_unsupported_type'],
    ['f5', 'cbor_unsupported_type'],
    ['f93c00', 'cbor_unsupported_type'],
    ['fb3ff0000000000000', 'cbor_unsupported_type'],
    ['a10000', 'cbor_unsupported_type'],
    ['62c0af', 'cbor_invalid_utf8'],
    ['63eda080', 'cbor_invalid_utf8'],
    ['61ff', 'cbor_invalid_utf8'],
    ['a2616201616101', 'cbor_unsorted_keys'],
    ['a262696401616101', 'cbor_unsorted_keys'],
    ['a2616101616102', 'cbor_duplicate_key'],
    ['a16161a16161a16161a16161a1616101', 'cbor_malformed'],
  ])('rejects %s with %s', (hex, code) => {
    expect(decodeError(hex)).toBe(code)
  })

  it('allows deeper nesting when asked', () => {
    const nested = fromHex('a16161a1616101')
    expect(() => decodeCbor(nested, { maxDepth: 1 })).toThrow(RecordError)
    expect(decodeCbor(nested, { maxDepth: 2 })).toEqual(new Map([['a', new Map([['a', 1]])]]))
  })
})
