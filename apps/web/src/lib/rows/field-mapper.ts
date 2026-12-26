import type { Field } from '@certinova/render'

/** Which column fills each field. Fields without a column show their sample value. */
export interface FieldMapping {
  /** Field key → column name. */
  readonly columns: ReadonlyMap<string, string>
  readonly unmatched: readonly Field[]
}

/** Matches a list's columns to a design's fields: `listFieldMapper` in lib/recipients. */
export interface FieldMapper {
  map(fields: readonly Field[], columns: readonly string[]): FieldMapping
}
