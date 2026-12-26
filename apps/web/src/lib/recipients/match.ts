import type { Field, RowValues } from '@certinova/render'
import type { RecipientFieldMap } from '@certinova/storage'
import type { FieldMapper, FieldMapping } from '@/lib/rows/field-mapper.ts'
import type { RowRecord } from './table.ts'

/** Column → design field key, or null for "Not on design". Stored with the list. */
export type FieldMap = Readonly<RecipientFieldMap>

export type MatchConfidence = 'exact' | 'likely' | 'none'

export interface FieldMapSuggestion {
  readonly map: RecipientFieldMap
  readonly confidence: Record<string, MatchConfidence>
}

/** Headers that mean the recipient's name. */
export const NAME_SYNONYMS: readonly string[] = [
  'name',
  'full name',
  'recipient',
  'recipient name',
  'participant',
  'participant name',
  'student',
  'student name',
  'candidate',
  'candidate name',
  'attendee',
  'attendee name',
  'naam',
  'नाम',
  'पूरा नाम',
]

/**
 * Groups of headers that mean the same thing. A group only applies when the design has a field
 * named like one of its members, so an "Email" column stays "Not on design" otherwise.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['email', 'e-mail', 'email address', 'email id', 'mail', 'mail id'],
  ['phone', 'mobile', 'phone number', 'mobile number', 'contact', 'contact number'],
  ['course', 'course name', 'program', 'programme', 'course title'],
  ['roll no', 'roll number', 'roll', 'enrollment no', 'enrolment no', 'registration no'],
  ['photo', 'photo file', 'image', 'picture', 'photo name'],
  ['date', 'completion date', 'date of completion'],
  ['grade', 'score', 'marks', 'result'],
]

export interface MatchOptions {
  readonly nameSynonyms?: readonly string[]
  readonly groups?: readonly (readonly string[])[]
  /** Lowest similarity, 0 to 1, for a "likely" match. */
  readonly threshold?: number
}

const COMBINING_DIACRITICS = /[\u0300-\u036f]/g

/**
 * Lower case, Latin accents removed, NFC, every run of punctuation or spaces as one space.
 * Devanagari vowel signs stay: they are letters, not accents.
 */
export function normalizeLabel(text: string): string {
  return text
    .normalize('NFKD')
    .replace(COMBINING_DIACRITICS, '')
    .normalize('NFC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
}

const compact = (normalized: string) => normalized.replace(/ /g, '')

const STOP_WORDS = new Set(['of', 'the', 'a', 'an', 'for', 'in'])
/** Words that say little on their own: "Course Name" is about the course, not a name. */
const WEAK_WORDS = new Set(['name', 'no', 'number', 'id', 'date', 'title', 'text', 'value'])
const weight = (token: string) => (STOP_WORDS.has(token) ? 0 : WEAK_WORDS.has(token) ? 0.5 : 1)

/** 0.5 to 1 when every candidate word is in the column, by the share of the column they cover. */
function containment(column: readonly string[], candidate: readonly string[]): number {
  const words = candidate.filter((token) => weight(token) > 0)
  if (words.length === 0 || !words.every((token) => column.includes(token))) return 0
  const total = column.reduce((sum, token) => sum + weight(token), 0)
  if (total === 0) return 0
  const covered = column.filter((token) => words.includes(token))
  return 0.5 + (0.5 * covered.reduce((sum, token) => sum + weight(token), 0)) / total
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = current
  }
  return previous[b.length]!
}

/** Edit-distance similarity for typos ("Cource"); words under 5 letters must match exactly. */
function typoSimilarity(a: string, b: string): number {
  if (Math.min(a.length, b.length) < 5) return 0
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length)
}

interface Form {
  readonly compact: string
  readonly tokens: readonly string[]
  /** Whether a partial match counts, not just an equal one. */
  readonly fuzzy: boolean
  /** The field's own key or label, which beats a synonym. */
  readonly own: boolean
}

function form(text: string): Form {
  const normalized = normalizeLabel(text)
  return {
    compact: compact(normalized),
    tokens: normalized.split(' ').filter(Boolean),
    fuzzy: true,
    own: false,
  }
}

/** "Student" alone must match exactly, or "Student ID" would read as the name. */
const NAME_WORDS = ['name', 'नाम']

function namedForm(text: string): Form {
  const f = form(text)
  return { ...f, fuzzy: f.tokens.some((token) => NAME_WORDS.includes(token)) }
}

function fieldForms(field: Field, nameSynonyms: readonly string[], groups: MatchOptions['groups']) {
  const forms = [field.key, field.label]
    .map((text) => ({ ...form(text), own: true }))
    .filter((f) => f.compact !== '')
  const own = forms.map((f) => f.compact)
  const extra = field.role === 'name' ? nameSynonyms.map((text) => namedForm(text)) : []
  for (const group of groups ?? []) {
    if (group.some((member) => own.includes(form(member).compact))) extra.push(...group.map(form))
  }
  const seen = new Set(own)
  for (const f of extra) {
    if (f.compact && !seen.has(f.compact)) {
      seen.add(f.compact)
      forms.push(f)
    }
  }
  return forms
}

interface Pair {
  readonly column: number
  readonly field: number
  readonly score: number
  readonly exact: boolean
}

/**
 * P5.4: suggests which column fills each field. Exact when a column equals the field's key,
 * label or a synonym after normalizing; likely when the words or the spelling are close. Each
 * field takes at most one column and each column one field: exact first, then by score, field
 * order and column order, so the same input always gives the same map.
 */
export function suggestFieldMap(
  columns: readonly string[],
  fields: readonly Field[],
  options: MatchOptions = {},
): FieldMapSuggestion {
  const nameSynonyms = options.nameSynonyms ?? NAME_SYNONYMS
  const groups = options.groups ?? SYNONYM_GROUPS
  const threshold = options.threshold ?? 0.75
  const columnForms = columns.map(form)
  const pairs: Pair[] = []
  fields.forEach((field, f) => {
    const forms = fieldForms(field, nameSynonyms, groups)
    columnForms.forEach((column, c) => {
      if (column.compact === '') return
      let score = 0
      for (const option of forms) {
        if (option.compact === column.compact) {
          pairs.push({ column: c, field: f, score: option.own ? 1 : 0.99, exact: true })
          return
        }
        if (!option.fuzzy) continue
        score = Math.max(
          score,
          containment(column.tokens, option.tokens),
          typoSimilarity(column.compact, option.compact),
        )
      }
      if (score >= threshold) pairs.push({ column: c, field: f, score, exact: false })
    })
  })
  pairs.sort(
    (a, b) =>
      Number(b.exact) - Number(a.exact) ||
      b.score - a.score ||
      a.field - b.field ||
      a.column - b.column,
  )

  const map: RecipientFieldMap = {}
  const confidence: Record<string, MatchConfidence> = {}
  for (const column of columns) {
    map[column] = null
    confidence[column] = 'none'
  }
  const usedFields = new Set<number>()
  const usedColumns = new Set<number>()
  for (const pair of pairs) {
    if (usedFields.has(pair.field) || usedColumns.has(pair.column)) continue
    usedFields.add(pair.field)
    usedColumns.add(pair.column)
    const column = columns[pair.column]!
    map[column] = fields[pair.field]!.key
    confidence[column] = pair.exact ? 'exact' : 'likely'
  }
  return { map, confidence }
}

/** Field key → its column. When two columns name one field, the first wins. */
export function columnsByField(map: FieldMap): Map<string, string> {
  const out = new Map<string, string>()
  for (const [column, field] of Object.entries(map)) {
    if (field !== null && !out.has(field)) out.set(field, column)
  }
  return out
}

/** A row's values by field key. Fields without a column are left out. */
export function applyFieldMap(row: RowRecord, map: FieldMap, fields: readonly Field[]): RowValues {
  const byField = columnsByField(map)
  const values: Record<string, string> = {}
  for (const field of fields) {
    const column = byField.get(field.key)
    if (column !== undefined) values[field.key] = row[column] ?? ''
  }
  return values
}

function toMapping(fields: readonly Field[], byField: ReadonlyMap<string, string>): FieldMapping {
  const columns = new Map<string, string>()
  for (const field of fields) {
    const column = byField.get(field.key)
    if (column !== undefined) columns.set(field.key, column)
  }
  return { columns, unmatched: fields.filter((field) => !columns.has(field.key)) }
}

/** The P4 `FieldMapper` from a stored map. Columns no longer in the list are ignored. */
export function storedFieldMapper(map: FieldMap): FieldMapper {
  return {
    map(fields, columns) {
      const present = new Set(columns)
      const byField = new Map([...columnsByField(map)].filter(([, column]) => present.has(column)))
      return toMapping(fields, byField)
    },
  }
}

/** The P4 `FieldMapper` backed by `suggestFieldMap`: a drop-in for the interim header matcher. */
export function suggestingFieldMapper(options: MatchOptions = {}): FieldMapper {
  return {
    map(fields, columns) {
      return toMapping(fields, columnsByField(suggestFieldMap(columns, fields, options).map))
    },
  }
}

/** A list's stored map, or suggestions for a list saved before it had one. */
export function listFieldMapper(fieldMap: FieldMap, options: MatchOptions = {}): FieldMapper {
  return Object.keys(fieldMap).length > 0
    ? storedFieldMapper(fieldMap)
    : suggestingFieldMapper(options)
}
