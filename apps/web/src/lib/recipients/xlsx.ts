import readXlsxFile from 'read-excel-file/universal'
import { BUILTIN_FORMATS, formatDateCode, formatNumber, isoDate } from './cell-format.ts'
import { resolveHeader } from './csv.ts'
import {
  buildTable,
  ImportError,
  MAX_FILE_BYTES,
  type HeaderOption,
  type ImportResult,
} from './table.ts'

/** A number cell's text as stored in the file, before any float rounding. */
export interface RawNumber {
  readonly raw: string
}

export interface RawCell {
  readonly value: string | boolean | Date | RawNumber | null
  readonly formatId?: number
  readonly format?: string
}

export interface RawSheet {
  readonly name: string
  readonly cells: readonly (readonly (RawCell | null)[])[]
}

/** Reads every sheet of an .xlsx file. Injectable so tests and workers can swap it. */
export type XlsxReader = (bytes: Uint8Array) => Promise<RawSheet[]>

export const readExcelSheets: XlsxReader = async (bytes) => {
  const sheets = await readXlsxFile<RawNumber>(bytes, {
    detailed: true,
    parseNumber: (raw) => ({ raw }),
    trim: false,
    // Parsing stays on the calling thread; run the import in a worker for very large files.
    worker: false,
  })
  return sheets.map((sheet) => ({ name: sheet.sheet, cells: sheet.cells as RawSheet['cells'] }))
}

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const ZIP = [0x50, 0x4b, 0x03, 0x04]
const startsWith = (bytes: Uint8Array, signature: readonly number[]) =>
  signature.every((byte, i) => bytes[i] === byte)

/** Rejects files read-excel-file cannot open, with a message the user can act on. */
export function checkXlsxBytes(bytes: Uint8Array): void {
  if (bytes.length > MAX_FILE_BYTES) {
    throw new ImportError(
      'too-large',
      'The file is larger than 20 MB. Split it into smaller lists.',
    )
  }
  if (startsWith(bytes, OLE)) {
    throw new ImportError(
      'xls',
      'This is an old Excel file (.xls) or a password-protected workbook. Open it in Excel and save it as .xlsx or CSV.',
    )
  }
  if (!startsWith(bytes, ZIP)) {
    throw new ImportError('not-xlsx', 'This is not an Excel .xlsx file.')
  }
}

const isRawNumber = (value: unknown): value is RawNumber =>
  typeof value === 'object' && value !== null && 'raw' in value

/** A cell as text: dates and numbers as the cell shows them where possible, booleans in caps. */
export function cellText(cell: RawCell | null | undefined): string {
  if (!cell || cell.value === null || cell.value === undefined) return ''
  const { value } = cell
  const code =
    cell.format ?? (cell.formatId === undefined ? undefined : BUILTIN_FORMATS[cell.formatId])
  if (typeof value === 'string') return value
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    return (code && formatDateCode(value, code)) || isoDate(value)
  }
  if (isRawNumber(value)) return formatNumber(value.raw, code)
  return String(value)
}

export interface SheetInfo {
  readonly name: string
  /** Rows with at least one value, header included. */
  readonly rows: number
}

export interface Workbook {
  readonly sheets: readonly SheetInfo[]
  /** The first sheet that has data, or the first sheet. */
  readonly defaultSheet: string
  read(sheet: string, options?: { readonly hasHeader?: HeaderOption }): ImportResult
}

export interface WorkbookOptions {
  readonly fileName?: string
  readonly reader?: XlsxReader
}

/** P5.2: opens an .xlsx file once; the UI lists its sheets and reads the one the user picks. */
export async function openWorkbook(
  bytes: Uint8Array,
  options: WorkbookOptions = {},
): Promise<Workbook> {
  checkXlsxBytes(bytes)
  let sheets: RawSheet[]
  try {
    sheets = await (options.reader ?? readExcelSheets)(bytes)
  } catch {
    throw new ImportError('unreadable', 'The workbook could not be read. It may be damaged.')
  }
  if (sheets.length === 0) throw new ImportError('empty', 'The workbook has no sheets.')

  const texts = new Map<string, string[][]>()
  const textOf = (sheet: RawSheet) => {
    let rows = texts.get(sheet.name)
    if (!rows) {
      rows = sheet.cells.map((row) => (row ?? []).map(cellText))
      texts.set(sheet.name, rows)
    }
    return rows
  }
  const info = sheets.map((sheet) => ({
    name: sheet.name,
    rows: textOf(sheet).filter((row) => row.some((cell) => cell.trim() !== '')).length,
  }))

  return {
    sheets: info,
    defaultSheet: (info.find((sheet) => sheet.rows > 0) ?? info[0]!).name,
    read(name, readOptions = {}) {
      const sheet = sheets.find((s) => s.name === name)
      if (!sheet) throw new ImportError('sheet-not-found', `There is no sheet named “${name}”.`)
      const cells = textOf(sheet)
      const { hasHeader, looksLikeData } = resolveHeader(readOptions.hasHeader, cells)
      const built = buildTable(cells, { hasHeader })
      return {
        table: built.table,
        meta: {
          source: 'xlsx',
          ...(options.fileName === undefined ? {} : { fileName: options.fileName }),
          sheetName: name,
          hasHeader,
          headerLooksLikeData: looksLikeData,
          warnings: built.warnings,
        },
      }
    },
  }
}
