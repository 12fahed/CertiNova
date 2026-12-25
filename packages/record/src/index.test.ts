import { describe, expect, it } from 'vitest'
import { RECORD_VERSION, isSupportedRecordVersion } from './index.ts'

describe('isSupportedRecordVersion', () => {
  it('accepts the current version only', () => {
    expect(isSupportedRecordVersion(RECORD_VERSION)).toBe(true)
    expect(isSupportedRecordVersion(RECORD_VERSION + 1)).toBe(false)
    expect(isSupportedRecordVersion('1')).toBe(false)
  })
})
