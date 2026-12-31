import {
  MAX_RECIPIENT_COLUMNS,
  type RecipientListSource,
  type RecipientSourceKind,
} from '@certinova/storage'
import { detectPlatform, type Platform } from '@/lib/capabilities.ts'

/** A parsed recipient list: header names and string cells, one array per row. */
export interface Table {
  readonly columns: readonly string[]
  readonly rows: readonly (readonly string[])[]
}

/** A row's cells by column name, as storage keeps them. */
export type RowRecord = Readonly<Record<string, string>>

export type SourceKind = RecipientSourceKind

export type ImportWarning =
  | { readonly kind: 'encoding-guessed'; readonly encoding: string }
  | { readonly kind: 'rows-truncated'; readonly kept: number; readonly total: number }
  | { readonly kind: 'columns-truncated'; readonly kept: number; readonly total: number }
  | { readonly kind: 'malformed'; readonly count: number; readonly firstRow: number }

export interface ImportMeta {
  readonly source: SourceKind
  readonly fileName?: string
  readonly encoding?: string
  readonly delimiter?: string
  readonly sheetName?: string
  /** The shared link a Google Sheet was read from. */
  readonly url?: string
  /** Whether the first row was read as the header. */
  readonly hasHeader: boolean
  /** The first row reads like data, so the UI can offer "First row is a recipient". */
  readonly headerLooksLikeData: boolean
  readonly warnings: readonly ImportWarning[]
}

export interface ImportResult {
  readonly table: Table
  readonly meta: ImportMeta
}

/** `true` / `false` force a choice; `'auto'` uses the header guess. */
export type HeaderOption = boolean | 'auto'

export interface ImportLimits {
  readonly maxFileBytes: number
  readonly maxRows: number
}

/** The web keeps lists to what a browser tab handles well; the desktop app has no limit. */
export function importLimits(platform: Platform): ImportLimits {
  return platform === 'desktop'
    ? { maxFileBytes: Infinity, maxRows: Infinity }
    : { maxFileBytes: 20_000_000, maxRows: 50_000 }
}

const limits = importLimits(detectPlatform())
export const MAX_FILE_BYTES = limits.maxFileBytes
export const MAX_ROWS = limits.maxRows
export const MAX_COLUMNS = MAX_RECIPIENT_COLUMNS

export type ImportErrorCode =
  | 'empty'
  | 'too-large'
  | 'xls'
  | 'not-xlsx'
  | 'sheet-not-found'
  | 'unreadable'
  | 'sheets-url'
  | 'sheets-not-public'
  | 'sheets-not-found'
  | 'sheets-network'
  | 'photos-too-many'
  | 'photos-too-large'
  | 'photos-unreadable'

/** An import that cannot go on. `message` is a sentence for the user. */
export class ImportError extends Error {
  override readonly name = 'ImportError'
  constructor(
    readonly code: ImportErrorCode,
    message: string,
  ) {
    super(message)
  }
}

export interface BuildOptions {
  readonly hasHeader: boolean
  readonly maxRows?: number
  readonly maxColumns?: number
}

export interface BuiltTable {
  readonly table: Table
  readonly warnings: ImportWarning[]
}

const isBlank = (row: readonly string[]): boolean => row.every((cell) => cell === '')

/** Header names that are unique (case-insensitive) and never blank. */
export function uniqueColumns(headers: readonly string[]): string[] {
  const taken = new Set<string>()
  const named = headers.map((header, i) => header.trim() || `Column ${i + 1}`)
  const reserved = new Set(named.map((name) => name.toLocaleLowerCase()))
  return named.map((name) => {
    let candidate = name
    if (taken.has(candidate.toLocaleLowerCase())) {
      for (let n = 2; ; n++) {
        candidate = `${name} (${n})`
        const key = candidate.toLocaleLowerCase()
        if (!taken.has(key) && !reserved.has(key)) break
      }
    }
    taken.add(candidate.toLocaleLowerCase())
    return candidate
  })
}

/**
 * Turns raw cells into a table: trims cells, drops empty rows and unnamed empty columns, names
 * blank and repeated headers, and applies the row and column caps.
 */
export function buildTable(raw: readonly (readonly string[])[], options: BuildOptions): BuiltTable {
  const maxRows = options.maxRows ?? MAX_ROWS
  const maxColumns = options.maxColumns ?? MAX_COLUMNS
  const warnings: ImportWarning[] = []

  const rows = raw.map((row) => row.map((cell) => (cell ?? '').trim())).filter((r) => !isBlank(r))
  const header = options.hasHeader ? (rows.shift() ?? []) : []
  let width = header.length
  for (const row of rows) width = Math.max(width, row.length)

  const keep: number[] = []
  for (let c = 0; c < width; c++) {
    const named = (header[c] ?? '') !== ''
    if (named || rows.some((row) => (row[c] ?? '') !== '')) keep.push(c)
  }
  if (keep.length > maxColumns) {
    warnings.push({ kind: 'columns-truncated', kept: maxColumns, total: keep.length })
    keep.length = maxColumns
  }
  if (rows.length > maxRows) {
    warnings.push({ kind: 'rows-truncated', kept: maxRows, total: rows.length })
    rows.length = maxRows
  }

  const headers = options.hasHeader
    ? keep.map((c) => header[c] ?? '')
    : keep.length === 1
      ? ['Name']
      : keep.map(() => '')
  const columns = uniqueColumns(headers)
  const body = rows.map((row) => keep.map((c) => row[c] ?? ''))
  return { table: { columns, rows: body }, warnings }
}

export function toRecords(table: Table): RowRecord[] {
  return table.rows.map((row) => {
    const record: Record<string, string> = {}
    table.columns.forEach((column, i) => (record[column] = row[i] ?? ''))
    return record
  })
}

/** An empty list for typing rows by hand, one column per design field. */
export function manualTable(labels: readonly string[]): Table {
  return { columns: uniqueColumns(labels), rows: [] }
}

/** Where the rows came from, as storage keeps it with the list. */
export function listSource(meta: ImportMeta): RecipientListSource {
  return {
    kind: meta.source,
    ...(meta.fileName === undefined ? {} : { name: meta.fileName }),
    ...(meta.sheetName === undefined ? {} : { sheet: meta.sheetName }),
    ...(meta.url === undefined ? {} : { url: meta.url }),
  }
}

export function warningMessage(warning: ImportWarning): string {
  switch (warning.kind) {
    case 'encoding-guessed':
      return 'The file is not UTF-8, so it was read as Western (Windows-1252). Check accented letters.'
    case 'rows-truncated':
      return `The list has ${warning.total.toLocaleString('en-US')} rows. Only the first ${warning.kept.toLocaleString('en-US')} were kept.`
    case 'columns-truncated':
      return `The list has ${warning.total} columns. Only the first ${warning.kept} were kept.`
    case 'malformed':
      return `${warning.count === 1 ? '1 row has' : `${warning.count} rows have`} a quote that never closes, starting at row ${warning.firstRow}. Check those rows.`
  }
}
