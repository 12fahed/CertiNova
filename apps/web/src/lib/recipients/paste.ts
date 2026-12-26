import { resolveHeader, splitDelimited } from './csv.ts'
import { firstLineIsHeader } from './header.ts'
import { buildTable, ImportError, type HeaderOption, type ImportResult } from './table.ts'

export interface PasteOptions {
  readonly hasHeader?: HeaderOption
}

/**
 * P5.2: text pasted from Excel or Google Sheets (tab-separated, quoted cells may hold line
 * breaks) or plain lines, one name per line, which become a single "Name" column.
 */
export function parsePaste(text: string, options: PasteOptions = {}): ImportResult {
  const clean = text.replace(/^\uFEFF/, '')
  if (clean.trim() === '') throw new ImportError('empty', 'There is nothing to paste.')

  if (clean.includes('\t')) {
    const parsed = splitDelimited(clean, '\t')
    const { hasHeader, looksLikeData } = resolveHeader(options.hasHeader, parsed.cells)
    const built = buildTable(parsed.cells, { hasHeader })
    return {
      table: built.table,
      meta: {
        source: 'paste',
        delimiter: '\t',
        hasHeader,
        headerLooksLikeData: looksLikeData,
        warnings: parsed.malformed ? [parsed.malformed, ...built.warnings] : built.warnings,
      },
    }
  }

  const lines = clean
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const looksLikeHeader = firstLineIsHeader(lines)
  const hasHeader =
    options.hasHeader === undefined || options.hasHeader === 'auto'
      ? looksLikeHeader
      : options.hasHeader
  const built = buildTable(
    lines.map((line) => [line]),
    { hasHeader },
  )
  return {
    table: built.table,
    meta: {
      source: 'paste',
      hasHeader,
      headerLooksLikeData: !looksLikeHeader,
      warnings: built.warnings,
    },
  }
}
