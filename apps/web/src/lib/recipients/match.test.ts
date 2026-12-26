import { describe, expect, it } from 'vitest'
import type { Field } from '@certinova/render'
import {
  applyFieldMap,
  normalizeLabel,
  storedFieldMapper,
  suggestFieldMap,
  suggestingFieldMapper,
} from './match.ts'

const NAME: Field = { key: 'name', label: 'Name', role: 'name' }
const COURSE: Field = { key: 'course', label: 'Course' }
const DATE: Field = { key: 'start_date', label: 'Start date' }
const FIELDS = [NAME, COURSE, DATE]

describe('normalizeLabel', () => {
  it('ignores case, accents, punctuation and keeps Devanagari signs', () => {
    expect(normalizeLabel('  Start_Date. ')).toBe('start date')
    expect(normalizeLabel('Désignation')).toBe('designation')
    expect(normalizeLabel('E-Mail')).toBe('e mail')
    expect(normalizeLabel('पूरा नाम')).toBe('पूरा नाम')
  })
})

describe('suggestFieldMap', () => {
  it('matches keys, labels and name synonyms exactly', () => {
    const result = suggestFieldMap(['Student Name', 'COURSE', 'start-date', 'Email'], FIELDS)
    expect(result.map).toEqual({
      'Student Name': 'name',
      COURSE: 'course',
      'start-date': 'start_date',
      Email: null,
    })
    expect(result.confidence).toEqual({
      'Student Name': 'exact',
      COURSE: 'exact',
      'start-date': 'exact',
      Email: 'none',
    })
  })

  it('matches Hindi headers', () => {
    expect(suggestFieldMap(['पूरा नाम', 'Course'], FIELDS).map['पूरा नाम']).toBe('name')
    expect(suggestFieldMap(['नाम'], FIELDS).confidence['नाम']).toBe('exact')
  })

  it('finds likely matches by words and spelling', () => {
    const result = suggestFieldMap(['Participant Full Name', 'Cource', 'Date of start'], FIELDS)
    expect(result.map).toEqual({
      'Participant Full Name': 'name',
      Cource: 'course',
      'Date of start': 'start_date',
    })
    expect(result.confidence['Participant Full Name']).toBe('likely')
    expect(result.confidence['Cource']).toBe('likely')
    expect(suggestFieldMap(['Name of the Participant'], FIELDS).map).toEqual({
      'Name of the Participant': 'name',
    })
  })

  it('does not read IDs or other names as the recipient name', () => {
    const result = suggestFieldMap(['Student ID', 'Course Name', 'Email'], FIELDS)
    expect(result.map).toEqual({ 'Student ID': null, 'Course Name': 'course', Email: null })
  })

  it('maps email columns only when the design has an email field', () => {
    const email: Field = { key: 'email', label: 'Email' }
    expect(suggestFieldMap(['E-mail', 'Mail ID'], [NAME, email]).map).toEqual({
      'E-mail': 'email',
      'Mail ID': null,
    })
    expect(suggestFieldMap(['Mail ID'], [NAME, email]).map).toEqual({ 'Mail ID': 'email' })
    expect(suggestFieldMap(['Mail ID'], [NAME]).map).toEqual({ 'Mail ID': null })
  })

  it('gives each field one column, exact before likely, first column on ties', () => {
    const result = suggestFieldMap(['Full Name', 'Name', 'name '], FIELDS)
    expect(result.map).toEqual({ 'Full Name': null, Name: 'name', 'name ': null })
    expect(suggestFieldMap(['Name', 'Name (2)'], FIELDS).map).toEqual({
      Name: 'name',
      'Name (2)': null,
    })
  })

  it('is deterministic', () => {
    const columns = ['Participant', 'Course Title', 'Started', 'Recipient']
    expect(suggestFieldMap(columns, FIELDS)).toEqual(suggestFieldMap(columns, FIELDS))
  })
})

describe('applying a map', () => {
  const map = { 'Full name': 'name', Track: 'course', Email: null }

  it('keys row values by field and leaves unmapped fields out', () => {
    expect(
      applyFieldMap({ 'Full name': 'Priya', Track: 'Data', Email: 'p@x' }, map, FIELDS),
    ).toEqual({ name: 'Priya', course: 'Data' })
  })

  it('adapts a stored map to the P4 FieldMapper', () => {
    const mapping = storedFieldMapper(map).map(FIELDS, ['Full name', 'Email'])
    expect([...mapping.columns]).toEqual([['name', 'Full name']])
    expect(mapping.unmatched.map((f) => f.key)).toEqual(['course', 'start_date'])
    const suggested = suggestingFieldMapper().map(FIELDS, ['Student', 'Course'])
    expect(Object.fromEntries(suggested.columns)).toEqual({ name: 'Student', course: 'Course' })
  })
})
