import type { DesignDocument, RowValues, SystemValues } from '@certinova/render'

/** What the all-rows scan found for one element. */
export type IssueKind = 'shrink' | 'overflow' | 'fallback' | 'photo'

/** One row an issue applies to. `row` is the 0-based index in the list. */
export interface RowHit {
  readonly row: number
  readonly name: string
  /** The element's text for the row, or the photo file name. */
  readonly value: string
  /** The size the text was drawn at, in pt. Null for photos. */
  readonly size: number | null
}

export interface ElementIssue {
  readonly elementId: string
  readonly kind: IssueKind
  /** Rows with the issue. `hits` keeps the first MAX_HITS of them. */
  readonly count: number
  readonly hits: readonly RowHit[]
  /** shrink: the size below which a row counts as shrunk a lot. */
  readonly threshold?: number
  /** overflow of shrinking text: the smallest size it was allowed, when scanned. */
  readonly minSize?: number
  /** fallback: the family that drew the missing letters, null when no font has them. */
  readonly font?: string | null
  /** fallback: the letters, up to a few dozen. */
  readonly characters?: string
}

export interface ScanResult {
  readonly rows: number
  readonly issues: readonly ElementIssue[]
}

export interface ScanRequest {
  readonly type: 'scan'
  readonly id: number
  readonly design: DesignDocument
  /** Field values per row, in list order. */
  readonly rows: readonly RowValues[]
  /** Row labels (names) for the results, same order. */
  readonly names: readonly string[]
  /** Uploaded font files the design uses, by SHA-256. Bundled fonts are fetched by URL. */
  readonly fonts: Readonly<Record<string, Uint8Array>>
  /** The preview's short ID and dates, as on the canvas. */
  readonly system: SystemValues
  /** Pixel sizes of the list's photos, by the photo file names rows hold. Missing: no photo. */
  readonly photos?: ReadonlyMap<string, { readonly width: number; readonly height: number }>
}

export type ScanCommand = ScanRequest | { readonly type: 'cancel'; readonly id: number }

export type ScanEvent =
  | {
      readonly type: 'progress'
      readonly id: number
      readonly done: number
      readonly total: number
    }
  | { readonly type: 'done'; readonly id: number; readonly result: ScanResult; readonly ms: number }
  | { readonly type: 'error'; readonly id: number; readonly message: string }
