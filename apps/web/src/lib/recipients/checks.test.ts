import { describe, expect, it } from 'vitest'
import type { DesignDocument, Element } from '@certinova/render'
import {
  checkRows,
  labelsFrom,
  normalizeValue,
  problemRows,
  problemText,
  requiredFields,
  requirements,
  summaryNotices,
} from './checks.ts'
import { rowCountNotice } from './row-count.ts'

const base = { x: 0, y: 0, width: 10, height: 10, rotation: 0, opacity: 1, locked: false }

function text(id: string, fields: string[], hidden = false): Element {
  return {
    ...base,
    id,
    name: id,
    hidden,
    type: 'text',
    runs: [{ text: 'For ' }, ...fields.map((field) => ({ field }))],
  } as Element
}

const design = (elements: Element[], extraFields: string[] = []): DesignDocument =>
  ({
    format: 'certinova.design',
    v: 1,
    fields: [
      { key: 'name', label: 'Name', role: 'name' },
      { key: 'course', label: 'Course' },
      { key: 'gpa', label: 'GPA' },
      { key: 'photo', label: 'Photo' },
      { key: 'note', label: 'Note' },
      ...extraFields.map((key) => ({ key, label: key })),
    ],
    elements,
  }) as DesignDocument

const DESIGN = design([
  text('t1', ['name', 'course']),
  text('t2', ['note'], true),
  {
    ...base,
    id: 'q',
    name: 'q',
    hidden: false,
    type: 'qr',
    kind: 'plain',
    runs: [{ field: 'gpa' }],
  } as Element,
  { ...base, id: 'p', name: 'p', hidden: false, type: 'photo', field: 'photo' } as Element,
  { ...base, id: 'v', name: 'v', hidden: false, type: 'qr', kind: 'verify' } as Element,
])

describe('requirements', () => {
  it('collects fields from visible text, plain QR codes and photos, plus the name', () => {
    expect(requirements(DESIGN)).toEqual({
      required: ['name', 'course', 'gpa', 'photo'],
      nameField: 'name',
      photoFields: ['photo'],
    })
    expect(requiredFields(design([]))).toEqual(['name'])
    expect(requiredFields([design([text('a', ['course'])]), design([text('b', ['gpa'])])])).toEqual(
      ['name', 'course', 'gpa'],
    )
  })
})

const MAP = { Name: 'name', Course: 'course', GPA: 'gpa', Photo: 'photo', Email: null }
const req = requirements(DESIGN)
const labelOf = labelsFrom(DESIGN.fields)

describe('checkRows', () => {
  const rows = [
    { Name: 'Priya Sharma', Course: 'Data', GPA: '9', Photo: 'priya.jpg', Email: 'a' },
    { Name: 'Rahul', Course: '', GPA: '8', Photo: 'rahul.jpg', Email: 'b' },
    { Name: '  priya   SHARMA ', Course: 'data', GPA: '9', Photo: 'PRIYA.jpg', Email: 'c' },
    { Name: 'Asha', Course: ' ', GPA: '7', Photo: 'missing.png', Email: 'd' },
    { Name: 'Priya Sharma', Course: 'Design', GPA: '9', Photo: 'priya.jpg', Email: 'e' },
  ]
  const photos = new Set(['priya.jpg', 'rahul.jpg'])
  const result = checkRows(rows, MAP, req.required, {
    ...req,
    hasPhoto: (value) => photos.has(value.toLowerCase()),
  })

  it('finds missing values, missing photos and duplicates', () => {
    expect([...result.problems]).toEqual([
      [1, [{ kind: 'missing', field: 'course', blocks: true }]],
      [2, [{ kind: 'duplicate', of: 0, blocks: false }]],
      [
        3,
        [
          { kind: 'missing', field: 'course', blocks: true },
          { kind: 'missing-photo', field: 'photo', blocks: true },
        ],
      ],
    ])
    expect(result.summary).toEqual({
      rows: 5,
      blockedRows: 2,
      missing: { name: 0, course: 2, gpa: 0, photo: 0 },
      missingPhoto: { photo: 1 },
      duplicates: 1,
      unmapped: [],
      canIssue: false,
    })
    expect(problemRows(result)).toEqual([1, 2, 3])
    expect(problemRows(result, true)).toEqual([1, 3])
  })

  it('writes the notices and cell problems', () => {
    expect(summaryNotices(result.summary, labelOf)).toEqual([
      { tone: 'block', count: 2, text: 'rows have no course. They block issuing.' },
      { tone: 'block', count: 1, text: 'row has no matching photo. It blocks issuing.' },
      { tone: 'warn', count: 1, text: 'possible duplicate. You can still issue.' },
    ])
    expect(problemText({ kind: 'missing', field: 'course', blocks: true }, labelOf)).toBe(
      'Missing course',
    )
    expect(problemText({ kind: 'missing', field: 'gpa', blocks: true }, labelOf)).toBe(
      'Missing GPA',
    )
    expect(problemText({ kind: 'duplicate', of: 40, blocks: false }, labelOf)).toBe(
      'Duplicate of row 41',
    )
  })

  it('lets duplicates through and blocks on unmapped required fields', () => {
    const dupes = checkRows([{ Name: 'A' }, { Name: 'a' }], { Name: 'name' }, ['name'], {
      nameField: 'name',
    })
    expect(dupes.summary).toMatchObject({ duplicates: 1, canIssue: true })
    const unmapped = checkRows([{ Name: 'A' }], { Name: 'name' }, ['name', 'course'], {
      nameField: 'name',
    })
    expect(unmapped.summary).toMatchObject({ unmapped: ['course'], missing: { course: 1 } })
    expect(unmapped.summary.canIssue).toBe(false)
    expect(checkRows([], MAP, ['name']).summary.canIssue).toBe(false)
  })

  it('compares only the name when nothing else is mapped', () => {
    const only = checkRows(
      [
        { N: 'Priya', X: '1' },
        { N: 'priya', X: '2' },
      ],
      { N: 'name', X: null },
      ['name'],
      { nameField: 'name' },
    )
    expect(only.summary.duplicates).toBe(1)
  })

  it('normalizes names for duplicates', () => {
    expect(normalizeValue('  Jose\u0301   MÜLLER ')).toBe('josé müller')
  })

  it('checks 50,000 rows quickly', () => {
    const many = Array.from({ length: 50_000 }, (_, i) => ({
      Name: `Person ${i % 49_000}`,
      Course: i % 1000 === 0 ? '' : 'Data',
      GPA: '9',
      Photo: `p${i % 49_000}.jpg`,
      Email: `${i}@x`,
    }))
    const started = performance.now()
    const big = checkRows(many, MAP, req.required, { ...req, hasPhoto: () => true })
    const elapsed = performance.now() - started
    expect(big.summary.missing['course']).toBe(50)
    expect(big.summary.duplicates).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(1000)
  })
})

describe('rowCountNotice', () => {
  it('warns above 2,000 rows on the web only', () => {
    expect(rowCountNotice(2000, 'web')).toEqual({ kind: 'none' })
    expect(rowCountNotice(2001, 'web')).toEqual({
      kind: 'large-list',
      message: 'Large lists can be slow in the browser. The desktop app handles any size.',
    })
    expect(rowCountNotice(100_000, 'desktop')).toEqual({ kind: 'none' })
  })
})
