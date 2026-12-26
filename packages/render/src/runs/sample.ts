import type { DesignDocument } from '../design/types.ts'
import type { RowValues } from './resolve.ts'

/** The studio preview row: each field's sample value, or empty. */
export function sampleRow(design: DesignDocument): RowValues {
  return Object.fromEntries(design.fields.map((field) => [field.key, field.sample ?? '']))
}
