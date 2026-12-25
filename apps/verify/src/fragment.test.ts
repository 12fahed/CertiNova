import { describe, expect, it } from 'vitest'
import { readRecordFragment } from './fragment.ts'

describe('readRecordFragment', () => {
  it('returns the fragment without the hash sign', () => {
    expect(readRecordFragment('#abc')).toBe('abc')
  })

  it('returns null when there is no fragment', () => {
    expect(readRecordFragment('')).toBeNull()
    expect(readRecordFragment('#')).toBeNull()
  })
})
