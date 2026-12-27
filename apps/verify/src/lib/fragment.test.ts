import { describe, expect, it } from 'vitest'
import {
  fragmentFromLink,
  looksLikeVerifyLink,
  pageUrlFor,
  readRecordFragment,
} from './fragment.ts'

describe('readRecordFragment', () => {
  it('returns the fragment without the hash sign', () => {
    expect(readRecordFragment('#abc.def')).toBe('abc.def')
  })

  it('returns null when there is no fragment', () => {
    expect(readRecordFragment('')).toBeNull()
    expect(readRecordFragment('#')).toBeNull()
  })
})

describe('fragmentFromLink', () => {
  it('accepts full links, #fragments and bare fragments', () => {
    expect(fragmentFromLink('  https://verify.example/#abc.def \n')).toBe('abc.def')
    expect(fragmentFromLink('http://localhost:5174/#abc.def')).toBe('abc.def')
    expect(fragmentFromLink('#abc.def')).toBe('abc.def')
    expect(fragmentFromLink('abc.def')).toBe('abc.def')
  })

  it('refuses text that cannot be a verify link', () => {
    expect(fragmentFromLink('')).toBeNull()
    expect(fragmentFromLink('https://example.com/page')).toBeNull()
    expect(fragmentFromLink('hello')).toBeNull()
    expect(fragmentFromLink('https://verify.example/#')).toBeNull()
  })

  it('keeps broken fragments, so the check can explain them', () => {
    expect(fragmentFromLink('https://verify.example/#abc')).toBe('abc')
    expect(looksLikeVerifyLink('https://verify.example/#abc')).toBe(false)
    expect(looksLikeVerifyLink('https://verify.example/#AAAA.AAAA')).toBe(true)
  })
})

describe('pageUrlFor', () => {
  it('puts the fragment on this page', () => {
    expect(pageUrlFor('abc.def', { origin: 'https://verify.example', pathname: '/' })).toBe(
      'https://verify.example/#abc.def',
    )
  })
})
