import type { Field } from '@certinova/render'

/** Which column fills each field. Fields without a column show their sample value. */
export interface FieldMapping {
  /** Field key → column name. */
  readonly columns: ReadonlyMap<string, string>
  readonly unmatched: readonly Field[]
}

/** Matches a recipient list's columns to a design's fields. P5.4 replaces the interim matcher. */
export interface FieldMapper {
  map(fields: readonly Field[], columns: readonly string[]): FieldMapping
}

/** Headers that mean "the recipient's name" when no column is named after the name field. */
export const NAME_HEADERS: readonly string[] = [
  'name',
  'full name',
  'fullname',
  'recipient',
  'recipient name',
  'participant',
  'participant name',
  'student',
  'student name',
  'नाम',
]

/** Case-, space-, underscore- and hyphen-insensitive form of a header or field label. */
export function normalizeHeader(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[\s_-]+/gu, '')
}

/**
 * The interim matcher: a column matches a field when it equals the field's key or label after
 * normalizing. The name field also takes a common name header. Each column fills one field.
 */
export function createHeaderMatcher(nameHeaders: readonly string[] = NAME_HEADERS): FieldMapper {
  const names = new Set(nameHeaders.map(normalizeHeader))
  return {
    map(fields, columns) {
      const byHeader = new Map<string, string>()
      for (const column of columns) {
        const key = normalizeHeader(column)
        if (key && !byHeader.has(key)) byHeader.set(key, column)
      }
      const used = new Set<string>()
      const matched = new Map<string, string>()
      const take = (field: Field, column: string | undefined): boolean => {
        if (column === undefined || used.has(column)) return false
        used.add(column)
        matched.set(field.key, column)
        return true
      }

      for (const field of fields) {
        const candidates = [field.key, field.label].map(normalizeHeader)
        candidates.some((candidate) => take(field, byHeader.get(candidate)))
      }
      const nameField = fields.find((field) => field.role === 'name')
      if (nameField && !matched.has(nameField.key)) {
        const column = columns.find((c) => !used.has(c) && names.has(normalizeHeader(c)))
        take(nameField, column)
      }
      return { columns: matched, unmatched: fields.filter((field) => !matched.has(field.key)) }
    },
  }
}
