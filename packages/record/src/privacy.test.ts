import { describe, expect, it } from 'vitest'
import { createHashedRecipient, hashName, matchesName, normaliseName } from './privacy.ts'
import { RecordError } from './errors.ts'
import { counterRandom, fixed, sampleRecord } from './test-fixtures.ts'

describe('privacy mode', () => {
  it.each([
    ['  Ada   Lovelace ', 'ada lovelace'],
    ['ADA\u2003LOVELACE', 'ada lovelace'],
    ['Ada\r\nLovelace', 'ada lovelace'],
    ['A\u0301da', 'áda'],
    ['ΣΊΣΥΦΟΣ', 'σίσυφος'],
    ['', ''],
  ])('normalises %j to %j', (input, expected) => {
    expect(normaliseName(input)).toBe(expected)
  })

  it('is locale independent for dotted I', () => {
    expect(normaliseName('I')).toBe('i')
    expect(normaliseName('İ')).toBe('i\u0307')
  })

  it('hashes salt || normalised name', () => {
    const salt = fixed('salt', 8)
    expect(hashName('Ada Lovelace', salt)).toEqual(hashName(' ada  lovelace', salt))
    expect(hashName('Ada Lovelace', salt)).not.toEqual(hashName('Ada Lovelace', fixed('salt2', 8)))
    expect(hashName('x', salt)).toHaveLength(16)
    expect(() => hashName('x', new Uint8Array(7))).toThrow(RecordError)
  })

  it('matches typed names against hashed and clear records', () => {
    const hashed = sampleRecord({
      recipient: createHashedRecipient('Zoë Saldaña', counterRandom()),
    })
    expect(matchesName(hashed, 'zoe\u0308 saldan\u0303a')).toBe(true)
    expect(matchesName(hashed, 'Zoe Saldana')).toBe(false)
    const clear = sampleRecord()
    expect(matchesName(clear, 'ADA lovelace ')).toBe(true)
    expect(matchesName(clear, 'Ada')).toBe(false)
  })
})
