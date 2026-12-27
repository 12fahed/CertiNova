import { SYNONYM_GROUPS } from '@/lib/recipients/match.ts'
import type { RowOutcome } from './outcome.ts'

export interface RecipientsCsvRow {
  readonly name: string
  readonly email?: string
  readonly fileName: string
  /** Verifiable batches only. */
  readonly verifyUrl?: string
  readonly shortId?: string
}

export interface RecipientsCsvOptions {
  /** Default: when any row has an email. */
  readonly email?: boolean
  /** Default: when any row has a verify link. */
  readonly verifyLink?: boolean
  /** Default: when any row has a short ID. */
  readonly shortId?: boolean
}

const BOM = '\uFEFF'
const CRLF = '\r\n'
// A spreadsheet runs cells that start with these as formulas.
const FORMULA_START = /^[=+\-@\t\r]/
const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/

/** UTF-8 CSV (BOM, CRLF) of names, emails, file names, verify links and short IDs. */
export function buildRecipientsCsv(
  rows: readonly RecipientsCsvRow[],
  options: RecipientsCsvOptions = {},
): string {
  const email = options.email ?? rows.some((row) => row.email)
  const link = options.verifyLink ?? rows.some((row) => row.verifyUrl)
  const id = options.shortId ?? rows.some((row) => row.shortId)
  const header = [
    'Name',
    ...(email ? ['Email'] : []),
    'File name',
    ...(link ? ['Verify link'] : []),
    ...(id ? ['Short ID'] : []),
  ]
  const lines = [header.map(csvCell).join(',')]
  for (const row of rows) {
    const cells = [
      row.name,
      ...(email ? [row.email ?? ''] : []),
      row.fileName,
      ...(link ? [row.verifyUrl ?? ''] : []),
      ...(id ? [row.shortId ?? ''] : []),
    ]
    lines.push(cells.map(csvCell).join(','))
  }
  return BOM + lines.join(CRLF) + CRLF
}

/** One cell: formula-like text gets a leading apostrophe, then quoting where needed. */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value
  return NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** CSV rows for the issued rows of a finished run. */
export function csvRowsFrom(outcomes: readonly RowOutcome[]): RecipientsCsvRow[] {
  return outcomes
    .filter((outcome) => outcome.status === 'ok')
    .map((outcome) => ({
      name: outcome.name,
      fileName: outcome.fileName,
      ...(outcome.email && { email: outcome.email }),
      ...(outcome.record && { shortId: outcome.record.shortId }),
      ...(outcome.record && outcome.kind === 'verifiable' && { verifyUrl: outcome.record.url }),
    }))
}

const EMAIL_HEADERS = new Set(SYNONYM_GROUPS.find((group) => group.includes('email')) ?? ['email'])

/** The list column that holds emails, by its header ("Email", "E-mail", "Mail ID" ...). */
export function findEmailColumn(columns: readonly string[]): string | null {
  return columns.find((column) => EMAIL_HEADERS.has(column.trim().toLowerCase())) ?? null
}
