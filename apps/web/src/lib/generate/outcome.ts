import type { RowFailure } from './errors.ts'
import type { GenerateKind } from './job.ts'
import type { IssuedRecord } from './records.ts'

/** What happened to one row, reported in row order. */
export interface RowOutcome {
  /** 0-based position in the job. */
  readonly index: number
  /** The row number people see. */
  readonly number: number
  readonly kind: GenerateKind
  /** The name field's value, '' when the design has none. */
  readonly name: string
  readonly email?: string
  readonly status: 'ok' | 'failed'
  /** The file in the output. For a combined PDF, the part file; see `page`. */
  readonly fileName: string
  /** Combined PDF: 1-based page in `fileName`. */
  readonly page?: number
  /** Sample and verifiable rows that were drawn: store `cbor` and `signature` with the batch row. */
  readonly record?: IssuedRecord
  /** Scene asset keys of the photos drawn on the certificate. */
  readonly photos: readonly string[]
  readonly failure?: RowFailure
}
