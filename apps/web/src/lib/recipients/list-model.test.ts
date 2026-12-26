import { describe, expect, it } from 'vitest'
import type { Field } from '@certinova/render'
import type { RecipientList } from '@certinova/storage'
import { design, NAME, photo, text } from '@/test/docs.ts'
import { checkRows, labelsFrom, type RowProblem } from './checks.ts'
import { listEntryTarget } from './list-entry.ts'
import {
  assignField,
  dropKey,
  freeColumnName,
  leaveDetail,
  listNameFrom,
  mapFor,
  mergeFieldMap,
  photoFieldKeys,
  projectFields,
  renameInMap,
  renameKey,
  rowMatcher,
  sourceLine,
  unionColumns,
  visibleRows,
} from './list-model.ts'

const COURSE: Field = { key: 'course', label: 'Course' }
const EMAIL: Field = { key: 'email', label: 'Email' }
const FIELDS = [NAME, COURSE, EMAIL]

describe('project fields', () => {
  it('unions the fields of every design, first label wins', () => {
    const a = design([text('t')], [NAME, COURSE])
    const b = design([text('t')], [{ ...NAME, label: 'Full name' }, EMAIL])
    expect(projectFields([a, b]).map((f) => `${f.key}:${f.label}`)).toEqual([
      'name:Name',
      'course:Course',
      'email:Email',
    ])
  })

  it('finds photo fields, hidden elements too', () => {
    const doc = design(
      [photo('p', 'photo', { hidden: true })],
      [NAME, { key: 'photo', label: 'Photo' }],
    )
    expect(photoFieldKeys([doc])).toEqual(['photo'])
  })
})

describe('field map edits', () => {
  it('moves a field that another column had', () => {
    const map = { 'Full Name': 'name', Course: 'course', Email: null }
    expect(assignField(map, 'Email', 'course')).toEqual({
      'Full Name': 'name',
      Course: null,
      Email: 'course',
    })
    expect(assignField(map, 'Course', null)).toEqual({
      'Full Name': 'name',
      Course: null,
      Email: null,
    })
  })

  it('keeps known columns and suggests for new ones among free fields', () => {
    const merged = mergeFieldMap(
      { Who: 'name', Course: 'course', Gone: 'email' },
      ['Who', 'Course', 'Name', 'E-mail'],
      FIELDS,
    )
    // "Name" would match the name field, but "Who" keeps it.
    expect(merged.map).toEqual({ Who: 'name', Course: 'course', Name: null, 'E-mail': 'email' })
    expect(merged.confidence['Who']).toBe('exact')
  })

  it('drops fields that no design has any more', () => {
    expect(mergeFieldMap({ Track: 'track' }, ['Track'], FIELDS).map).toEqual({ Track: null })
  })

  it('renames and drops keys and columns', () => {
    expect(renameKey({ A: '1', B: '2' }, 'A', 'C')).toEqual({ C: '1', B: '2' })
    expect(dropKey({ A: '1', B: '2' }, 'A')).toEqual({ B: '2' })
    expect(renameInMap({ A: 'name', B: null }, 'B', 'C')).toEqual({ A: 'name', C: null })
    expect(mapFor({ A: 'name', Z: 'course' }, ['A', 'B'])).toEqual({ A: 'name', B: null })
    expect(freeColumnName(['Name', 'Course'], 'course')).toBe('course (2)')
    expect(freeColumnName(['Name'], '  ')).toBe('Column')
    expect(unionColumns(['A', 'B'], ['B', 'C'])).toEqual(['A', 'B', 'C'])
  })
})

describe('rows shown', () => {
  const problems = new Map<number, RowProblem[]>([
    [4, [{ kind: 'duplicate', of: 1, blocks: false }]],
    [2, [{ kind: 'missing', field: 'course', blocks: true }]],
    [7, [{ kind: 'missing', field: 'course', blocks: true }]],
  ])

  it('lists blocked rows first in the problems tab', () => {
    expect(visibleRows(8, problems, 'problems')).toEqual([2, 7, 4])
    expect(visibleRows(3, problems, 'all')).toEqual([0, 1, 2])
    expect(visibleRows(8, problems, 'problems', (i) => i !== 7)).toEqual([2, 4])
  })

  it('searches every value, ignoring case and spacing', () => {
    const match = rowMatcher('  PRIYA  sharma')!
    expect(match({ Name: 'Priya Sharma', Course: 'X' })).toBe(true)
    expect(match({ Name: 'Ravi', Email: 'priya sharma@example.com' })).toBe(true)
    expect(match({ Name: 'Ravi' })).toBe(false)
    expect(rowMatcher('   ')).toBeNull()
  })
})

describe('words', () => {
  const labelOf = labelsFrom(FIELDS)

  it('says what still blocks issuing when leaving', () => {
    const rows = [
      { N: 'A', C: '' },
      { N: 'B', C: '' },
      { N: 'C', C: 'x' },
    ]
    const map = { N: 'name', C: 'course' }
    const two = checkRows(rows, map, ['name', 'course'], { nameField: 'name' })
    expect(leaveDetail(two.summary, labelOf)).toBe(
      'Your edits are saved. 2 rows still have no course, so they cannot be issued until you fix them.',
    )
    const one = checkRows(rows.slice(1), map, ['name', 'course'], { nameField: 'name' })
    expect(leaveDetail(one.summary, labelOf)).toBe(
      'Your edits are saved. 1 row still has no course, so it cannot be issued until you fix it.',
    )
    const mixed = checkRows(
      [
        { N: '', C: '' },
        { N: 'B', C: '' },
      ],
      map,
      ['name', 'course'],
    )
    expect(leaveDetail(mixed.summary, labelOf)).toBe(
      'Your edits are saved. 2 rows still have problems, so they cannot be issued until you fix them.',
    )
    const clean = checkRows(rows.slice(2), map, ['name', 'course'])
    expect(leaveDetail(clean.summary, labelOf)).toBeNull()
  })

  it('describes where the rows came from', () => {
    const list = (source: RecipientList['source'], rowCount = 312) => ({ rowCount, source })
    expect(sourceLine(list({ kind: 'xlsx', name: 'participants.xlsx', sheet: 'S' }))).toBe(
      '312 rows from participants.xlsx',
    )
    expect(sourceLine(list({ kind: 'sheet', url: 'https://x' }, 1))).toBe(
      '1 row from Google Sheets',
    )
    expect(sourceLine(list({ kind: 'paste' }))).toBe('312 rows, pasted')
    expect(sourceLine(list(null, 0))).toBe('0 rows')
    expect(listNameFrom('participants.xlsx', 'X')).toBe('participants')
    expect(listNameFrom(undefined, 'X')).toBe('X')
  })
})

describe('list entry', () => {
  const lists = [
    { id: 'a', updatedAt: 1 },
    { id: 'b', updatedAt: 5 },
  ]

  it('opens the requested list, else the latest, else the new-list dialog', () => {
    expect(listEntryTarget('p', lists, 'a')).toBe('/projects/p/recipients/a')
    expect(listEntryTarget('p', lists)).toBe('/projects/p/recipients/b')
    expect(listEntryTarget('p', [])).toEqual({ path: '/projects/p', query: { new: 'list' } })
  })
})
