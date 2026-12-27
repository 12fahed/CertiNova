import { describe, expect, it } from 'vitest'
import { fromEpochDays, shortId } from '@certinova/record'
import type { DesignDocument } from '@certinova/render'
import { TODAY, record } from '@/test/fixtures.ts'
import { HIDDEN_NAME, PHOTO_PLACEHOLDER, fieldLabels, recordRow, recordSystem } from './rows.ts'

const design = {
  format: 'certinova.design',
  v: 1,
  page: { width: 842, height: 595, background: { kind: 'color', color: '#ffffff' } },
  fields: [
    { key: 'name', label: 'Name', role: 'name' },
    { key: 'course', label: 'Course' },
    { key: 'grade', label: 'Grade' },
    { key: 'photo', label: 'Photo' },
  ],
  elements: [
    {
      type: 'photo',
      field: 'photo',
      id: 'p',
      name: 'Photo',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      fit: 'cover',
      radius: 0,
    },
  ],
} as unknown as DesignDocument

describe('recordRow', () => {
  it('rebuilds the row from the signed name and fields', () => {
    expect(recordRow(design, record(), null)).toEqual({
      name: 'Ada Lovelace',
      course: 'Analytical Engines',
      grade: '',
      photo: PHOTO_PLACEHOLDER,
    })
  })

  it('hides a privacy-mode name until it matched', () => {
    const hidden = record({
      recipient: { kind: 'hashed', nameHash: new Uint8Array(16), salt: new Uint8Array(8) },
    })
    expect(recordRow(design, hidden, null)['name']).toBe(HIDDEN_NAME)
    expect(recordRow(design, hidden, 'Ada Lovelace')['name']).toBe('Ada Lovelace')
  })

  it('prints the short ID and the signed dates', () => {
    const value = record({ expiresOn: TODAY + 5 })
    expect(recordSystem(value)).toEqual({
      shortId: shortId(value.id),
      issueDate: fromEpochDays(TODAY - 10),
      expiryDate: fromEpochDays(TODAY + 5),
    })
    expect(recordSystem(record()).expiryDate).toBeNull()
  })

  it('reads the field labels', () => {
    expect(fieldLabels(design)).toEqual({
      name: 'Name',
      course: 'Course',
      grade: 'Grade',
      photo: 'Photo',
    })
  })
})
