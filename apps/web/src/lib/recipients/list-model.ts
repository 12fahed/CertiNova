import { parseDesign, type DesignDocument, type Field } from '@certinova/render'
import type { Design, RecipientFieldMap, RecipientList, RecipientValues } from '@certinova/storage'
import { plural } from '@/lib/format.ts'
import {
  fieldNoun,
  normalizeValue,
  type CheckSummary,
  type LabelOf,
  type RowProblem,
} from './checks.ts'
import { suggestFieldMap, type FieldMapSuggestion } from './match.ts'

/** A project's design that parsed, with its id and name for the "Check against" choice. */
export interface ProjectDesign {
  readonly id: string
  readonly name: string
  readonly document: DesignDocument
}

/** Stored designs that are valid documents. Broken ones are left out of matching and checks. */
export function projectDesigns(designs: readonly Design[]): ProjectDesign[] {
  return designs.flatMap((design) => {
    const parsed = parseDesign(design.document)
    return parsed.ok ? [{ id: design.id, name: design.name, document: parsed.value }] : []
  })
}

/** Every field of every design, by key. The first design that has a key gives its label. */
export function projectFields(designs: readonly DesignDocument[]): Field[] {
  const out = new Map<string, Field>()
  for (const design of designs) {
    for (const field of design.fields) if (!out.has(field.key)) out.set(field.key, field)
  }
  return [...out.values()]
}

/** Fields any design draws as a photo, hidden elements included. */
export function photoFieldKeys(designs: readonly DesignDocument[]): string[] {
  const keys = new Set<string>()
  for (const design of designs) {
    for (const element of design.elements) if (element.type === 'photo') keys.add(element.field)
  }
  return [...keys]
}

/** Puts `field` on `column`. A field fills one column, so the column that had it lets go. */
export function assignField(
  map: RecipientFieldMap,
  column: string,
  field: string | null,
): RecipientFieldMap {
  const next: RecipientFieldMap = {}
  for (const [key, value] of Object.entries(map)) {
    next[key] = key === column ? field : field !== null && value === field ? null : value
  }
  if (!(column in next)) next[column] = field
  return next
}

/**
 * The map for a list's new columns: columns it already knew keep their field (when the field
 * still exists), new columns get suggestions among the fields no column has yet.
 */
export function mergeFieldMap(
  previous: RecipientFieldMap,
  columns: readonly string[],
  fields: readonly Field[],
): FieldMapSuggestion {
  const known = new Set(fields.map((field) => field.key))
  const kept = new Map<string, string | null>()
  for (const column of columns) {
    if (!(column in previous)) continue
    const field = previous[column] ?? null
    kept.set(column, field !== null && known.has(field) ? field : null)
  }
  const taken = new Set([...kept.values()].filter((field) => field !== null))
  const fresh = columns.filter((column) => !kept.has(column))
  const suggested = suggestFieldMap(
    fresh,
    fields.filter((field) => !taken.has(field.key)),
  )
  const map: RecipientFieldMap = {}
  const confidence: FieldMapSuggestion['confidence'] = {}
  for (const column of columns) {
    if (kept.has(column)) {
      map[column] = kept.get(column) ?? null
      confidence[column] = 'exact'
    } else {
      map[column] = suggested.map[column] ?? null
      confidence[column] = suggested.confidence[column] ?? 'none'
    }
  }
  return { map, confidence }
}

/** Only the entries for `columns`, in their order; a column without an entry is not on the design. */
export function mapFor(map: RecipientFieldMap, columns: readonly string[]): RecipientFieldMap {
  const out: RecipientFieldMap = {}
  for (const column of columns) out[column] = map[column] ?? null
  return out
}

/** `wanted`, or `wanted (2)`, … when a column already has that name (case-insensitive). */
export function freeColumnName(columns: readonly string[], wanted: string): string {
  const base = wanted.trim() || 'Column'
  const taken = new Set(columns.map((column) => column.toLocaleLowerCase()))
  if (!taken.has(base.toLocaleLowerCase())) return base
  for (let n = 2; ; n++) {
    const name = `${base} (${n})`
    if (!taken.has(name.toLocaleLowerCase())) return name
  }
}

/** Existing columns, then the new ones, for rows added from another file. */
export function unionColumns(existing: readonly string[], incoming: readonly string[]): string[] {
  const out = [...existing]
  for (const column of incoming) if (!out.includes(column)) out.push(column)
  return out
}

export function renameKey(values: RecipientValues, from: string, to: string): RecipientValues {
  const out: RecipientValues = {}
  for (const [key, value] of Object.entries(values)) out[key === from ? to : key] = value
  return out
}

export function dropKey(values: RecipientValues, name: string): RecipientValues {
  const out: RecipientValues = {}
  for (const [key, value] of Object.entries(values)) if (key !== name) out[key] = value
  return out
}

export function renameInMap(map: RecipientFieldMap, from: string, to: string): RecipientFieldMap {
  const out: RecipientFieldMap = {}
  for (const [key, value] of Object.entries(map)) out[key === from ? to : key] = value
  return out
}

export type RowFilter = 'all' | 'problems'

/** A test for the search box over every value of a row, or null when the query is empty. */
export function rowMatcher(query: string): ((values: RecipientValues) => boolean) | null {
  const needle = normalizeValue(query)
  if (needle === '') return null
  return (values) => {
    for (const key in values) {
      if (normalizeValue(values[key] ?? '').includes(needle)) return true
    }
    return false
  }
}

/**
 * Row indices the grid shows. "Problems" lists blocked rows first, then rows that only warn,
 * each in list order.
 */
export function visibleRows(
  count: number,
  problems: ReadonlyMap<number, readonly RowProblem[]>,
  filter: RowFilter,
  matches: ((index: number) => boolean) | null = null,
): number[] {
  if (filter === 'all') {
    const out: number[] = []
    for (let i = 0; i < count; i++) if (!matches || matches(i)) out.push(i)
    return out
  }
  const blocked: number[] = []
  const warned: number[] = []
  for (const [index, list] of problems) {
    if (index >= count || (matches && !matches(index))) continue
    ;(list.some((problem) => problem.blocks) ? blocked : warned).push(index)
  }
  return [...blocked.sort((a, b) => a - b), ...warned.sort((a, b) => a - b)]
}

/**
 * The leave dialog's sentence when rows still block issuing, or null when nothing blocks:
 * "Your edits are saved. 2 rows still have no course, so they cannot be issued until you fix them."
 */
export function leaveDetail(summary: CheckSummary, labelOf: LabelOf): string | null {
  if (summary.blockedRows === 0) return null
  const missing = Object.entries(summary.missing).filter(([, count]) => count > 0)
  const photos = Object.values(summary.missingPhoto).reduce((sum, count) => sum + count, 0)
  const one = summary.blockedRows === 1
  let what: string
  if (missing.length === 1 && photos === 0) {
    const [field] = missing[0]!
    what = `${plural(summary.blockedRows, 'row')} still ${one ? 'has' : 'have'} no ${fieldNoun(labelOf(field))}`
  } else if (missing.length === 0 && photos > 0) {
    what = `${plural(summary.blockedRows, 'row')} still ${one ? 'has' : 'have'} no matching photo`
  } else {
    what = `${plural(summary.blockedRows, 'row')} still ${one ? 'has' : 'have'} problems`
  }
  return `Your edits are saved. ${what}, so ${one ? 'it cannot' : 'they cannot'} be issued until you fix ${one ? 'it' : 'them'}.`
}

/** "312 rows from participants.xlsx", "12 rows, pasted". */
export function sourceLine(list: Pick<RecipientList, 'rowCount' | 'source'>): string {
  const rows = plural(list.rowCount, 'row')
  const source = list.source
  switch (source?.kind) {
    case 'csv':
    case 'xlsx':
      return source.name ? `${rows} from ${source.name}` : rows
    case 'sheet':
      return `${rows} from Google Sheets`
    case 'paste':
      return `${rows}, pasted`
    default:
      return rows
  }
}

/** A list name from a file name: "participants.xlsx" → "participants". */
export function listNameFrom(fileName: string | undefined, fallback: string): string {
  const base = (fileName ?? '').replace(/\.[^.]+$/, '').trim()
  return base || fallback
}
