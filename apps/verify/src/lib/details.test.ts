import { describe, expect, it } from 'vitest'
import { shortId } from '@certinova/record'
import { ISSUER_KEY_ID, TODAY, record } from '@/test/fixtures.ts'
import { formatDay } from './days.ts'
import { detailRows, labelFromKey, shortKeyId } from './details.ts'

describe('details', () => {
  it('labels fields from their keys until the design loads', () => {
    expect(labelFromKey('course')).toBe('Course')
    expect(labelFromKey('course_name')).toBe('Course name')
    expect(labelFromKey('finalGrade')).toBe('Final grade')
  })

  it('shortens key IDs', () => {
    expect(shortKeyId('0011223344556677')).toBe('00112233…6677')
  })

  it('lists project, fields, dates, short ID and key', () => {
    const value = record({ expiresOn: TODAY + 30, fields: { course: 'Engines', grade: 'A' } })
    const rows = detailRows({
      record: value,
      keyId: ISSUER_KEY_ID,
      labels: { course: 'Course title' },
      day: (d) => formatDay(d, 'en-GB'),
    })
    expect(rows.before).toEqual([
      { label: 'Project', value: 'Introduction to Computing' },
      { label: 'Course title', value: 'Engines' },
      { label: 'Grade', value: 'A' },
    ])
    expect(rows.after.map((row) => [row.label, row.value])).toEqual([
      ['Issued on', formatDay(TODAY - 10, 'en-GB')],
      ['Expires on', formatDay(TODAY + 30, 'en-GB')],
      ['Certificate ID', shortId(value.id)],
      ['Signing key', shortKeyId(ISSUER_KEY_ID)],
    ])
    expect(formatDay(TODAY, 'en-GB')).toBe('27 December 2026')
  })
})
