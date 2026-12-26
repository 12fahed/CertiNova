import { describe, expect, it } from 'vitest'
import { SYSTEM, design, textElement } from '../testing/fixtures.ts'
import { DATE_FORMATS } from '../design/validate/runs.ts'
import { formatDate } from './date-format.ts'
import { resolveRunsText, resolveTextSpans } from './resolve.ts'
import { sampleRow } from './sample.ts'
import { applyTransform } from './transform.ts'

describe('formatDate', () => {
  const date = new Date(Date.UTC(2026, 2, 5))

  it('writes every format with English month names', () => {
    expect(DATE_FORMATS.map((format) => formatDate(date, format))).toEqual([
      '5 March 2026',
      'March 5, 2026',
      '05/03/2026',
      '03/05/2026',
      '2026-03-05',
    ])
  })

  it('defaults to d MMMM yyyy and uses the UTC calendar date', () => {
    expect(formatDate(new Date('2026-12-31T23:30:00Z'))).toBe('31 December 2026')
  })
})

describe('applyTransform', () => {
  it('maps case for Latin and leaves Devanagari unchanged', () => {
    expect(applyTransform('Priya प्रिया', 'upper')).toBe('PRIYA प्रिया')
    expect(applyTransform('ÉCOLE Straße', 'lower')).toBe('école straße')
    expect(applyTransform('straße', 'upper')).toBe('STRASSE')
    expect(applyTransform('istanbul', 'upper')).toBe('ISTANBUL')
  })

  it('title-cases words after spaces and hyphens, not after apostrophes', () => {
    expect(applyTransform("PRIYA o'brien-sharma", 'title')).toBe("Priya O'brien-Sharma")
    expect(applyTransform('प्रिया शर्मा', 'title')).toBe('प्रिया शर्मा')
  })

  it('continues a word across runs for title case', () => {
    expect(applyTransform('ARMA', 'title', 'SH')).toBe('arma')
    expect(applyTransform('ARMA', 'title', 'Priya ')).toBe('Arma')
  })
})

describe('resolveTextSpans', () => {
  it('resolves text, field and system runs with merged styles', () => {
    const element = textElement({
      runs: [
        { text: 'Issued to ' },
        { field: 'name', style: { color: '#AA0000', font: { weight: 700 } } },
        { text: ' on ' },
        { system: 'issue-date', format: 'MMMM d, yyyy' },
        { text: ', valid until ' },
        { system: 'expiry-date' },
        { text: ' (' },
        { system: 'short-id' },
        { text: ')' },
      ],
    })
    const spans = resolveTextSpans(element, { name: 'Priya' }, SYSTEM)
    expect(spans.map((span) => span.text).join('')).toBe(
      'Issued to Priya on March 5, 2026, valid until 31 December 2028 (K7QX-2M9D)',
    )
    expect(spans[1]).toEqual({
      text: 'Priya',
      color: '#AA0000',
      font: { family: 'bundled:noto-sans', weight: 700, italic: false },
    })
    expect(spans[0]?.color).toBe('#141413')
  })

  it('drops empty values: missing fields and absent expiry dates', () => {
    const element = textElement({ runs: [{ field: 'course' }, { system: 'expiry-date' }] })
    expect(resolveTextSpans(element, {}, { ...SYSTEM, expiryDate: null })).toEqual([])
  })

  it('applies the element transform across runs', () => {
    const element = textElement({
      runs: [{ text: 'dr. ' }, { field: 'name' }],
      style: { ...textElement().style, transform: 'title' },
    })
    const spans = resolveTextSpans(element, { name: 'PRIYA SHARMA' }, SYSTEM)
    expect(spans.map((span) => span.text)).toEqual(['Dr. ', 'Priya Sharma'])
  })
})

describe('resolveRunsText and sampleRow', () => {
  it('joins runs without styling', () => {
    expect(resolveRunsText([{ text: 'ID ' }, { system: 'short-id' }], {}, SYSTEM)).toBe(
      'ID K7QX-2M9D',
    )
  })

  it('builds the preview row from samples', () => {
    expect(sampleRow(design([]))).toEqual({
      name: 'Priya Sharma',
      course: 'Data Science',
      photo: '',
    })
  })
})
