import { describe, expect, it } from 'vitest'
import type { BatchRow } from '@certinova/storage'
import { buildRecipientsCsv, type RowOutcome } from '@/lib/generate/index.ts'
import { testDesign } from '@/lib/generate/testing.ts'
import { labelsFrom } from '@/lib/recipients/checks.ts'
import { batchCsvRows, canRedraw, fromBatchRow, toBatchRows } from './batch-rows.ts'
import { failureLines, statusText, throughputText, timeLeftText } from './describe.ts'
import { batchOptions, outputFormat, parseDay, today } from './options.ts'
import { readiness } from './readiness.ts'
import { issueRows } from './rows.ts'

const design = testDesign()
const labelOf = labelsFrom(design.fields)
const list = {
  columns: ['Name', 'Course', 'E-mail'],
  fieldMap: { Name: 'name', Course: 'course', 'E-mail': null },
}
const rows = [
  { id: 'r1', values: { Name: 'Asha Rao', Course: 'Web', 'E-mail': 'asha@example.com' } },
  { id: 'r2', values: { Name: 'Ravi Kumar', Course: '', 'E-mail': '' } },
  { id: 'r3', values: { Name: 'Meera Iyer', Course: 'Data', 'E-mail': 'meera@example.com' } },
  { id: 'r4', values: { Name: '', Course: 'Data', 'E-mail': '' } },
]

describe('issue rows', () => {
  it('keeps the ready rows, numbered by list position, with emails', () => {
    const result = issueRows({ design, list, rows, photos: [] })
    expect(result.considered).toBe(4)
    expect(result.summary.blockedRows).toBe(2)
    expect(result.ready).toEqual([
      { number: 1, values: { name: 'Asha Rao', course: 'Web' }, email: 'asha@example.com' },
      { number: 3, values: { name: 'Meera Iyer', course: 'Data' }, email: 'meera@example.com' },
    ])
    expect([...result.problems.keys()]).toEqual([2, 4])
  })

  it('issues only the picked rows', () => {
    const result = issueRows({ design, list, rows, photos: [], selection: new Set(['r2', 'r3']) })
    expect(result.considered).toBe(2)
    expect(result.ready.map((row) => row.number)).toEqual([3])
    expect(result.summary.missing).toEqual({ name: 0, course: 1 })
  })

  it('blocks rows whose photo is missing', () => {
    const photoDesign = testDesign({ photo: true })
    const photoList = {
      columns: ['Name', 'Course', 'Photo'],
      fieldMap: { Name: 'name', Course: 'course', Photo: 'photo' },
    }
    const result = issueRows({
      design: photoDesign,
      list: photoList,
      rows: [
        { id: 'a', values: { Name: 'A', Course: 'X', Photo: 'a.png' } },
        { id: 'b', values: { Name: 'B', Course: 'X', Photo: 'b.png' } },
      ],
      photos: [{ id: 'p1', fileName: 'a.png' }],
    })
    expect(result.ready.map((row) => row.number)).toEqual([1])
    expect(result.summary.missingPhoto).toEqual({ photo: 1 })
  })
})

describe('readiness', () => {
  const summary = (patch = {}) => ({
    rows: 312,
    blockedRows: 2,
    missing: { name: 0, course: 2 },
    missingPhoto: {},
    duplicates: 0,
    unmapped: [],
    canIssue: false,
    ...patch,
  })

  it('offers the ready rows now and the rest later', () => {
    expect(readiness(summary(), labelOf, 310)).toEqual({
      tone: 'partial',
      problem: '2 rows have no course.',
      action: 'Issue the 310 ready rows now and the rest later, or',
      fix: 'fix them first',
      duplicates: null,
    })
  })

  it('joins several problems and says when nothing can go', () => {
    const state = readiness(
      summary({ blockedRows: 3, missing: { name: 1, course: 1 }, missingPhoto: { photo: 1 } }),
      labelOf,
      0,
    )
    expect(state.tone).toBe('blocked')
    expect(state.problem).toBe(
      '1 row has no name, 1 row has no course and 1 row has no matching photo.',
    )
  })

  it('names fields no column fills', () => {
    const state = readiness(summary({ blockedRows: 312, unmapped: ['course'] }), labelOf, 0)
    expect(state.problem).toBe('No column fills the course field.')
  })

  it('is ready when nothing blocks, and duplicates only warn', () => {
    const state = readiness(
      summary({ blockedRows: 0, missing: {}, duplicates: 2, canIssue: true }),
      labelOf,
      312,
    )
    expect(state).toMatchObject({ tone: 'ready', action: 'All 312 rows are ready to issue.' })
    expect(state.duplicates).toBe('2 possible duplicates. You can still issue them.')
  })
})

describe('batch rows', () => {
  const outcome = (index: number, patch: Partial<RowOutcome> = {}): RowOutcome => ({
    index,
    number: index + 1,
    kind: 'verifiable',
    name: `Person ${index + 1}`,
    status: 'ok',
    fileName: `Person ${index + 1}.pdf`,
    photos: [],
    ...patch,
  })
  const generate = [
    { number: 1, values: { name: '=HYPERLINK("x")', course: 'Web' }, email: 'p1@example.com' },
    { number: 2, values: { name: 'Person 2', course: 'Web' } },
  ]

  it('keeps issued rows only, with file name, name and email, and reads them back', () => {
    const input = toBatchRows(
      [
        outcome(0, { name: '=HYPERLINK("x")', email: 'p1@example.com' }),
        outcome(1, { status: 'failed' }),
      ],
      (i) => generate[i],
    )
    expect(input).toHaveLength(1)
    const stored: BatchRow = {
      id: 'b1',
      batchId: 'b',
      position: 0,
      values: input[0]!.values,
      record: null,
      signature: null,
    }
    expect(fromBatchRow(stored, 1)).toEqual({
      row: { number: 1, values: generate[0]!.values, email: 'p1@example.com' },
      name: '=HYPERLINK("x")',
      fileName: 'Person 1.pdf',
    })
    expect(canRedraw('plain', [fromBatchRow(stored, 1).row])).toBe(true)
    expect(canRedraw('verifiable', [fromBatchRow(stored, 1).row])).toBe(false)

    const csv = buildRecipientsCsv(batchCsvRows([stored], 'plain', 'https://v.example'))
    expect(csv.startsWith('\uFEFFName,Email,File name\r\n')).toBe(true)
    // Formula-like cells get a leading apostrophe.
    expect(csv).toContain(`"'=HYPERLINK(""x"")",p1@example.com,Person 1.pdf`)
  })
})

describe('describe', () => {
  it('words failures, rate and time left', () => {
    const failed = {
      index: 0,
      number: 12,
      kind: 'plain',
      name: 'Ravi',
      status: 'failed',
      fileName: '',
      photos: [],
      failure: { code: 'photo_missing', message: 'No photo for "ravi.png" (photo)' },
    } as const
    expect(failureLines([failed])).toEqual([
      { number: 12, name: 'Ravi', reason: 'No matching photo' },
    ])
    expect(
      failureLines([{ ...failed, failure: { code: 'url_too_long', message: '' } }])[0]!.reason,
    ).toBe('The verify link is too long for a QR code')
    const progress = {
      state: 'running',
      done: 186,
      failed: 0,
      total: 310,
      ratePerSecond: 40.2,
      secondsLeft: 3.1,
      threads: 4,
    } as const
    expect(throughputText(progress)).toBe('4 threads · about 40 a second')
    expect(statusText(progress)).toBe('About 3 seconds left')
    expect(timeLeftText(150)).toBe('About 3 minutes left')
    expect(statusText({ ...progress, state: 'paused' })).toBe('Paused')
  })
})

describe('options', () => {
  it('parses days as UTC dates and builds formats', () => {
    expect(parseDay('2027-03-31')?.toISOString()).toBe('2027-03-31T00:00:00.000Z')
    expect(parseDay('31/03/2027')).toBeNull()
    expect(today(new Date(2027, 2, 31, 23, 30)).toISOString()).toBe('2027-03-31T00:00:00.000Z')
    expect(outputFormat('png-zip', 'print')).toEqual({ type: 'png-zip', scale: 'print' })
    expect(outputFormat('pdf-zip', 2)).toEqual({ type: 'pdf-zip' })
  })
  it('reads batch options and ignores anything else', () => {
    const options = {
      projectTitle: 'Hackathon',
      fileNamePattern: '{name}',
      issueDate: 1,
      expiryDate: null,
    }
    expect(batchOptions({ options: { ...options, extra: true } })).toEqual({
      ...options,
      hideNames: false,
    })
    expect(batchOptions({ options: { ...options, hideNames: true } })?.hideNames).toBe(true)
    expect(batchOptions({ options: { ...options, hideNames: 'yes' } })?.hideNames).toBe(false)
    expect(batchOptions({ options: { ...options, expiryDate: 2 } })?.expiryDate).toBe(2)
    expect(batchOptions({ options: null })).toBeNull()
    expect(batchOptions({ options: [options] })).toBeNull()
    expect(batchOptions({ options: { ...options, issueDate: '1' } })).toBeNull()
    const { expiryDate: _, ...noExpiry } = options
    expect(batchOptions({ options: noExpiry })).toBeNull()
  })
})
