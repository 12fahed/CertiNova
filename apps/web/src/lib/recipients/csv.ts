import Papa from 'papaparse'
import { detectDelimiter, type Delimiter } from './delimiter.ts'
import { decodeText } from './encoding.ts'
import { firstRowLooksLikeData } from './header.ts'
import {
  buildTable,
  ImportError,
  MAX_FILE_BYTES,
  type HeaderOption,
  type ImportResult,
  type ImportWarning,
  type SourceKind,
} from './table.ts'

export interface CsvOptions {
  readonly fileName?: string
  readonly hasHeader?: HeaderOption
  /** Skips detection, for example when the user picks a delimiter. */
  readonly delimiter?: Delimiter
}

export interface ParsedText {
  readonly cells: string[][]
  readonly delimiter: Delimiter
  readonly malformed: ImportWarning | null
}

/** Splits delimited text into cells. Quoted fields may hold delimiters and line breaks. */
export function splitDelimited(
  text: string,
  delimiter: Delimiter = detectDelimiter(text),
): ParsedText {
  const result = Papa.parse<string[]>(text, {
    delimiter,
    quoteChar: '"',
    escapeChar: '"',
    header: false,
    skipEmptyLines: false,
    dynamicTyping: false,
  })
  const quoteErrors = result.errors.filter((error) => error.type === 'Quotes')
  const firstRow = Math.min(...quoteErrors.map((error) => error.row ?? 0))
  const malformed: ImportWarning | null =
    quoteErrors.length > 0
      ? { kind: 'malformed', count: quoteErrors.length, firstRow: firstRow + 1 }
      : null
  return { cells: result.data, delimiter, malformed }
}

export function resolveHeader(option: HeaderOption | undefined, cells: readonly string[][]) {
  const looksLikeData = firstRowLooksLikeData(
    cells.filter((row) => row.some((cell) => cell.trim() !== '')).slice(0, 51),
  )
  const hasHeader = option === undefined || option === 'auto' ? !looksLikeData : option
  return { hasHeader, looksLikeData }
}

/** Parses already-decoded delimited text, such as a Google Sheets export. */
export function parseDelimitedText(
  text: string,
  source: SourceKind,
  options: CsvOptions = {},
): ImportResult {
  const parsed = splitDelimited(text, options.delimiter)
  const { hasHeader, looksLikeData } = resolveHeader(options.hasHeader, parsed.cells)
  const built = buildTable(parsed.cells, { hasHeader })
  if (built.table.columns.length === 0) {
    throw new ImportError('empty', 'The file has no rows.')
  }
  const warnings = parsed.malformed ? [parsed.malformed, ...built.warnings] : built.warnings
  return {
    table: built.table,
    meta: {
      source,
      ...(options.fileName === undefined ? {} : { fileName: options.fileName }),
      delimiter: parsed.delimiter,
      hasHeader,
      headerLooksLikeData: looksLikeData,
      warnings,
    },
  }
}

/** P5.1: a CSV file's bytes, with encoding and delimiter detection. */
export function parseCsv(bytes: Uint8Array, options: CsvOptions = {}): ImportResult {
  if (bytes.length > MAX_FILE_BYTES) {
    throw new ImportError(
      'too-large',
      'The file is larger than 20 MB. Split it into smaller lists.',
    )
  }
  const decoded = decodeText(bytes)
  const result = parseDelimitedText(decoded.text, 'csv', options)
  const warnings: ImportWarning[] = decoded.guessed
    ? [{ kind: 'encoding-guessed', encoding: decoded.encoding }, ...result.meta.warnings]
    : [...result.meta.warnings]
  return {
    table: result.table,
    meta: { ...result.meta, encoding: decoded.encoding, warnings },
  }
}
