import { describe, expect, it } from 'vitest'
import type { DesignDocument, Field } from '@certinova/render'
import type { RecipientRow } from '@certinova/storage'
import { listFieldMapper } from '@/lib/recipients/match.ts'
import type { FieldMapper } from './field-mapper.ts'
import {
  createPositionMemory,
  parseRowNumber,
  rowCaption,
  searchRows,
  stepRow,
} from './navigation.ts'
import { createRowSource } from './row-source.ts'
import { nameColumn, rowLabel, rowValues } from './row-values.ts'

const FIELDS: Field[] = [
  { key: 'name', label: 'Name', role: 'name', sample: 'Ananya Krishnan' },
  { key: 'course', label: 'Course', sample: 'Web Development' },
  { key: 'start-date', label: 'Start date', sample: '6 January 2027' },
]

const design = { fields: FIELDS } as DesignDocument
const columnsOf = (mapper: FieldMapper, fields: Field[], columns: string[]) =>
  Object.fromEntries(mapper.map(fields, columns).columns)

describe('list field mapper', () => {
  it('uses the stored map and ignores columns the list no longer has', () => {
    const mapper = listFieldMapper({ Who: 'name', Track: 'course', Gone: 'start-date' })
    expect(columnsOf(mapper, FIELDS, ['Who', 'Track', 'Name'])).toEqual({
      name: 'Who',
      course: 'Track',
    })
    expect(mapper.map(FIELDS, ['Who']).unmatched.map((f) => f.key)).toEqual([
      'course',
      'start-date',
    ])
  })

  it('keeps "Not on design" columns out', () => {
    const mapper = listFieldMapper({ Name: null, Course: 'course' })
    expect(columnsOf(mapper, FIELDS, ['Name', 'Course'])).toEqual({ course: 'Course' })
  })

  it('suggests a map for lists saved without one', () => {
    expect(columnsOf(listFieldMapper({}), FIELDS, ['Full Name', 'course ', 'start_date'])).toEqual({
      name: 'Full Name',
      course: 'course ',
      'start-date': 'start_date',
    })
  })
})

describe('row values', () => {
  const mapping = listFieldMapper({}).map(FIELDS, ['Full name', 'Course'])

  it('maps columns and falls back to samples for unmatched fields', () => {
    expect(rowValues(design, mapping, { 'Full name': 'Priya', Course: '' })).toEqual({
      name: 'Priya',
      course: '',
      'start-date': '6 January 2027',
    })
  })

  it('labels a row by its name, or its first value', () => {
    const column = nameColumn(design, mapping)
    expect(column).toBe('Full name')
    expect(rowLabel({ 'Full name': ' Priya ', Course: 'X' }, column)).toBe('Priya')
    expect(rowLabel({ 'Full name': '', Course: 'X' }, column)).toBe('X')
    expect(rowLabel({ Course: 'Y' }, null)).toBe('Y')
  })
})

describe('row navigation', () => {
  it('steps within the list', () => {
    expect(stepRow(0, 10, -1)).toBe(0)
    expect(stepRow(3, 10, 1)).toBe(4)
    expect(stepRow(9, 10, 1)).toBe(9)
    expect(stepRow(50, 10, 0)).toBe(9)
    expect(stepRow(4, 0, 1)).toBe(0)
  })

  it('reads typed row numbers', () => {
    expect(parseRowNumber('14', 312)).toBe(13)
    expect(parseRowNumber(' 1 ', 3)).toBe(0)
    expect(parseRowNumber('0', 3)).toBeNull()
    expect(parseRowNumber('4', 3)).toBeNull()
    expect(parseRowNumber('2.5', 3)).toBeNull()
    expect(parseRowNumber('abc', 3)).toBeNull()
  })

  it('finds names, prefix matches first', () => {
    const labels = ['Ravi Kumar', 'Kumar Sanu', 'प्रिया शर्मा', 'ANIL kumar']
    expect(searchRows(labels, 'kumar')).toEqual([1, 0, 3])
    expect(searchRows(labels, 'प्रिया')).toEqual([2])
    expect(searchRows(labels, '  ')).toEqual([])
    expect(searchRows(labels, 'kumar', 2)).toEqual([1, 0])
  })

  it('captions the row', () => {
    expect(rowCaption(13, 312, 'Venkataraghavan S.')).toBe('Row 14 of 312 · Venkataraghavan S.')
    expect(rowCaption(0, 2000, '')).toBe('Row 1 of 2,000')
  })

  it('remembers the position per design', () => {
    const memory = createPositionMemory()
    expect(memory.get('d1')).toEqual({ kind: 'sample' })
    memory.set('d1', { kind: 'row', listId: 'l1', index: 4 })
    expect(memory.get('d1')).toEqual({ kind: 'row', listId: 'l1', index: 4 })
    expect(memory.get('d2')).toEqual({ kind: 'sample' })
    memory.set('d1', { kind: 'sample' })
    expect(memory.get('d1')).toEqual({ kind: 'sample' })
  })
})

describe('row source', () => {
  const all: RecipientRow[] = Array.from({ length: 7 }, (_, i) => ({
    id: `r${i}`,
    listId: 'l1',
    position: i,
    values: { Name: `Person ${i}` },
  }))
  const pages: { offset?: number; limit?: number }[] = []
  const source = createRowSource(
    {
      lists: async () =>
        [
          { id: 'l1', purgedAt: null },
          { id: 'l2', purgedAt: 5 },
        ] as never,
      rows: async (_id, page = {}) => {
        pages.push(page)
        const offset = page.offset ?? 0
        return all.slice(offset, offset + (page.limit ?? all.length))
      },
    },
    3,
  )

  it('reads every row page by page', async () => {
    const rows = await source.all('l1')
    expect(rows.map((r) => r['Name'])).toEqual(all.map((r) => r.values['Name']))
    expect(pages).toEqual([
      { offset: 0, limit: 3 },
      { offset: 3, limit: 3 },
      { offset: 6, limit: 3 },
    ])
  })

  it('skips purged lists and stops when aborted', async () => {
    expect((await source.lists('p1')).map((l) => l.id)).toEqual(['l1'])
    const abort = new AbortController()
    abort.abort()
    await expect(source.all('l1', abort.signal)).rejects.toThrow()
  })
})
