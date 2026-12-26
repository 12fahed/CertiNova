import type { SheetInfo } from './xlsx.ts'
import type { HeaderOption, ImportErrorCode, ImportResult } from './table.ts'

/** Messages to the import worker. Files are parsed there so big ones do not freeze the page. */
export type ImportRequest =
  | {
      readonly type: 'csv'
      readonly id: number
      readonly bytes: Uint8Array
      readonly fileName?: string
      readonly hasHeader?: HeaderOption
    }
  /** Opens a workbook and keeps it, so picking a sheet does not unpack the file again. */
  | {
      readonly type: 'xlsx'
      readonly id: number
      readonly bytes: Uint8Array
      readonly fileName?: string
    }
  | {
      readonly type: 'sheet'
      readonly id: number
      readonly sheet: string
      readonly hasHeader?: HeaderOption
    }

export type ImportReply =
  | {
      readonly id: number
      readonly ok: true
      readonly kind: 'table'
      readonly result: ImportResult
    }
  | {
      readonly id: number
      readonly ok: true
      readonly kind: 'workbook'
      readonly sheets: readonly SheetInfo[]
      readonly defaultSheet: string
    }
  | {
      readonly id: number
      readonly ok: false
      /** Null for an unexpected failure. */
      readonly code: ImportErrorCode | null
      readonly message: string
    }
