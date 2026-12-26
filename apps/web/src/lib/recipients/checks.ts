import type { DesignDocument, Field, Run } from '@certinova/render'
import { columnsByField, type FieldMap } from './match.ts'
import type { RowRecord } from './table.ts'

export interface Requirements {
  /** Field keys every row needs: used by visible elements, and the name field. */
  readonly required: readonly string[]
  readonly nameField: string | null
  /** Required fields that hold a photo file name. */
  readonly photoFields: readonly string[]
}

const fieldsOf = (runs: readonly Run[] | undefined): string[] =>
  (runs ?? []).flatMap((run) => ('field' in run ? [run.field] : []))

/** What the design(s) need from each row: fields in visible text, plain QR codes and photos. */
export function requirements(designs: DesignDocument | readonly DesignDocument[]): Requirements {
  const list: readonly DesignDocument[] = Array.isArray(designs)
    ? designs
    : [designs as DesignDocument]
  const required = new Set<string>()
  const photos = new Set<string>()
  let nameField: string | null = null
  for (const design of list) {
    const known = new Set(design.fields.map((field) => field.key))
    const name = design.fields.find((field) => field.role === 'name')
    if (name) {
      nameField ??= name.key
      required.add(name.key)
    }
    for (const element of design.elements) {
      if (element.hidden) continue
      const keys =
        element.type === 'text'
          ? fieldsOf(element.runs)
          : element.type === 'qr' && element.kind === 'plain'
            ? fieldsOf(element.runs)
            : element.type === 'photo'
              ? [element.field]
              : []
      for (const key of keys) {
        if (!known.has(key)) continue
        required.add(key)
        if (element.type === 'photo') photos.add(key)
      }
    }
  }
  return { required: [...required], nameField, photoFields: [...photos] }
}

export function requiredFields(designs: DesignDocument | readonly DesignDocument[]): string[] {
  return [...requirements(designs).required]
}

export type ProblemKind = 'missing' | 'missing-photo' | 'duplicate'

export type RowProblem =
  | { readonly kind: 'missing'; readonly field: string; readonly blocks: true }
  | { readonly kind: 'missing-photo'; readonly field: string; readonly blocks: true }
  /** `of` is the index of the first row with the same values. */
  | { readonly kind: 'duplicate'; readonly of: number; readonly blocks: false }

export interface CheckOptions {
  readonly nameField?: string | null
  readonly photoFields?: readonly string[]
  /** Whether a photo matches a row's photo file name. Without it, no photo matches. */
  readonly hasPhoto?: (fileName: string) => boolean
}

export interface CheckSummary {
  readonly rows: number
  /** Rows with a blocking problem. */
  readonly blockedRows: number
  /** Rows per field with an empty value. */
  readonly missing: Readonly<Record<string, number>>
  /** Rows per photo field whose file name matches no photo. */
  readonly missingPhoto: Readonly<Record<string, number>>
  /** Rows that repeat an earlier row. */
  readonly duplicates: number
  /** Required fields no column fills: every row misses them. */
  readonly unmapped: readonly string[]
  readonly canIssue: boolean
}

export interface CheckResult {
  /** Problems by row index; rows without problems are absent. */
  readonly problems: ReadonlyMap<number, readonly RowProblem[]>
  readonly summary: CheckSummary
}

/** NFC, case-folded, spaces collapsed: "  Priya  SHARMA" equals "priya sharma". */
export function normalizeValue(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase().replace(/\s+/gu, ' ').trim()
}

/**
 * P5.6: checks every row. A missing value of a required field, or a photo that matches no file,
 * blocks issuing; a duplicate only warns. Rows are duplicates when their names match after
 * normalizing and so does every other mapped field.
 */
export function checkRows(
  rows: readonly RowRecord[],
  map: FieldMap,
  required: readonly string[],
  options: CheckOptions = {},
): CheckResult {
  const byField = columnsByField(map)
  const photoFields = new Set(options.photoFields ?? [])
  const hasPhoto = options.hasPhoto ?? (() => false)
  const checks = required.map((field) => ({
    field,
    column: byField.get(field) ?? null,
    photo: photoFields.has(field),
  }))
  const nameColumn = options.nameField ? (byField.get(options.nameField) ?? null) : null
  const otherColumns = [...byField]
    .filter(([field]) => field !== options.nameField)
    .map(([, column]) => column)

  const missing: Record<string, number> = {}
  const missingPhoto: Record<string, number> = {}
  for (const { field, photo } of checks) {
    missing[field] = 0
    if (photo) missingPhoto[field] = 0
  }
  const problems = new Map<number, RowProblem[]>()
  const seen = new Map<string, number>()
  let duplicates = 0
  let blockedRows = 0

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]!
    let list: RowProblem[] | null = null
    for (const check of checks) {
      const value = check.column === null ? '' : (row[check.column] ?? '').trim()
      if (value === '') {
        ;(list ??= []).push({ kind: 'missing', field: check.field, blocks: true })
        missing[check.field]!++
      } else if (check.photo && !hasPhoto(value)) {
        ;(list ??= []).push({ kind: 'missing-photo', field: check.field, blocks: true })
        missingPhoto[check.field]!++
      }
    }
    if (list) blockedRows++
    if (nameColumn !== null) {
      const name = normalizeValue(row[nameColumn] ?? '')
      if (name !== '') {
        let key = name
        for (const column of otherColumns) key += `\u0000${normalizeValue(row[column] ?? '')}`
        const first = seen.get(key)
        if (first === undefined) seen.set(key, index)
        else {
          ;(list ??= []).push({ kind: 'duplicate', of: first, blocks: false })
          duplicates++
        }
      }
    }
    if (list) problems.set(index, list)
  }

  return {
    problems,
    summary: {
      rows: rows.length,
      blockedRows,
      missing,
      missingPhoto,
      duplicates,
      unmapped: checks.filter((check) => check.column === null).map((check) => check.field),
      canIssue: rows.length > 0 && blockedRows === 0,
    },
  }
}

/** Row indices with problems, optionally only blocking ones, for the grid's problems filter. */
export function problemRows(result: CheckResult, blockingOnly = false): number[] {
  const out: number[] = []
  for (const [index, list] of result.problems) {
    if (!blockingOnly || list.some((problem) => problem.blocks)) out.push(index)
  }
  return out.sort((a, b) => a - b)
}

export type LabelOf = (fieldKey: string) => string

export function labelsFrom(fields: readonly Field[]): LabelOf {
  const labels = new Map(fields.map((field) => [field.key, field.label]))
  return (key) => labels.get(key) ?? key
}

const isAcronym = (text: string) => /^[A-Z0-9]{2,}\b/.test(text)

/** "course", "GPA": Latin labels in lower case unless they are acronyms. */
function lowerLabel(label: string): string {
  const text = label.trim()
  return isAcronym(text) ? text : text.toLocaleLowerCase('en-US')
}

/** "a course", "an email", "a GPA", "“नाम”": an article for Latin labels. */
/** "course", or the label in quotes when it is not in Latin script. Reads right for plurals too. */
export function fieldNoun(label: string): string {
  const text = label.trim()
  return /^\p{Script=Latin}/u.test(text) ? lowerLabel(text) : `“${text}”`
}

/** One cell's problem, for the grid: "Missing course", "Duplicate of row 41". Rows count from 1. */
export function problemText(problem: RowProblem, labelOf: LabelOf): string {
  switch (problem.kind) {
    case 'missing':
      return `Missing ${lowerLabel(labelOf(problem.field))}`
    case 'missing-photo':
      return 'No matching photo'
    case 'duplicate':
      return `Duplicate of row ${problem.of + 1}`
  }
}

export interface Notice {
  readonly tone: 'block' | 'warn'
  readonly count: number
  /** The sentence after the count: "rows have no course. They block issuing." */
  readonly text: string
}

/** The summary as the UI shows it, blocking notices first. */
export function summaryNotices(summary: CheckSummary, labelOf: LabelOf): Notice[] {
  const notices: Notice[] = []
  const block = (count: number, many: string, one: string) =>
    count > 0 &&
    notices.push({
      tone: 'block',
      count,
      text: count === 1 ? `${one}. It blocks issuing.` : `${many}. They block issuing.`,
    })
  for (const [field, count] of Object.entries(summary.missing)) {
    const what = fieldNoun(labelOf(field))
    block(count, `rows have no ${what}`, `row has no ${what}`)
  }
  for (const [, count] of Object.entries(summary.missingPhoto)) {
    block(count, 'rows have no matching photo', 'row has no matching photo')
  }
  if (summary.duplicates > 0) {
    notices.push({
      tone: 'warn',
      count: summary.duplicates,
      text: `${summary.duplicates === 1 ? 'possible duplicate' : 'possible duplicates'}. You can still issue.`,
    })
  }
  return notices
}
