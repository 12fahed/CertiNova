import type { DesignDocument, RowValues } from '@certinova/render'

export type GenerateKind = 'plain' | 'sample' | 'verifiable'

/** Device px per pt. `print` is 300 dpi (300/72 px per pt). */
export type PngScale = 1 | 2 | 'print'

/**
 * `pdf-zip` and `png-zip` are one file per row. They go into a ZIP, or with `folder` (desktop)
 * straight into a folder the person picks.
 */
export type OutputFormat =
  | { readonly type: 'pdf-zip'; readonly folder?: boolean }
  | { readonly type: 'pdf-combined' }
  | { readonly type: 'png-zip'; readonly scale?: PngScale; readonly folder?: boolean }

/** A signed record kept with a batch row, for "download again". */
export interface StoredRecord {
  readonly record: Uint8Array
  readonly signature: Uint8Array
}

export interface GenerateRow {
  /** The row number people see (1-based list position). Used by `{row}` and in reports. */
  readonly number: number
  /** Field values by field key: mapped columns, unmatched fields' samples. */
  readonly values: RowValues
  /** For the CSV export, when the list has an email column. */
  readonly email?: string
  /** Download again: reuse this record and signature byte for byte. */
  readonly stored?: StoredRecord
}

/** Rows read page by page, so a long batch need not sit in memory at once. */
export interface GenerateRowSource {
  readonly count: number
  read(offset: number, limit: number): Promise<readonly GenerateRow[]>
}

export interface GenerateJob {
  readonly kind: GenerateKind
  /** The design version snapshot the batch issues. */
  readonly design: DesignDocument
  readonly rows: readonly GenerateRow[] | GenerateRowSource
  readonly format: OutputFormat
  /** Tokens: see file-names.ts. Default DEFAULT_FILE_NAME_PATTERN. */
  readonly fileNamePattern?: string
  readonly projectTitle: string
  readonly issueDate: Date
  readonly expiryDate?: Date | null
  /** `computeDesignHash(snapshot bytes)`, when the verify page may show the certificate image. */
  readonly designHash?: Uint8Array
  /** Store a salted name hash in the record instead of the name. */
  readonly privacyMode?: boolean
}

export const DEFAULT_FILE_NAME_PATTERN = '{name} - {project}'
export const DEFAULT_VERIFY_ORIGIN = 'https://certinova.pages.dev'
/** Pages per file of a combined PDF. */
export const PART_PAGES = 500
/** Above this many rows the in-memory fallback (no File System Access) gets a notice. */
export const IN_MEMORY_NOTICE_ROWS = 2000

export const PNG_PX_PER_PT: Readonly<Record<PngScale, number>> = {
  1: 1,
  2: 2,
  print: 300 / 72,
}

export function pngScale(format: OutputFormat): number {
  return format.type === 'png-zip' ? PNG_PX_PER_PT[format.scale ?? 1] : 1
}

/** One file per row into a folder, rather than a ZIP or a combined PDF. */
export function intoFolder(format: OutputFormat): boolean {
  return format.type !== 'pdf-combined' && format.folder === true
}

export function rowSource(rows: GenerateJob['rows']): GenerateRowSource {
  if (!Array.isArray(rows)) return rows as GenerateRowSource
  const list = rows as readonly GenerateRow[]
  return { count: list.length, read: async (offset, limit) => list.slice(offset, offset + limit) }
}

/** Plain certificates carry no record, so verify QR codes are left out of the design. */
export function designForKind(design: DesignDocument, kind: GenerateKind): DesignDocument {
  if (kind !== 'plain') return design
  return {
    ...design,
    elements: design.elements.filter((e) => !(e.type === 'qr' && e.kind === 'verify')),
  }
}

export function nameField(design: DesignDocument): string | null {
  return design.fields.find((field) => field.role === 'name')?.key ?? null
}
