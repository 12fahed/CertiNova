import type { DesignDocument, RowValues } from '@certinova/render'
import type { FieldMapping } from './field-mapper.ts'

/** A recipient row's cells by column name. */
export type RecipientCells = Readonly<Record<string, string>>

/** Field values for one recipient: mapped columns, and each unmatched field's sample. */
export function rowValues(
  design: DesignDocument,
  mapping: FieldMapping,
  cells: RecipientCells,
): RowValues {
  const values: Record<string, string> = {}
  for (const field of design.fields) {
    const column = mapping.columns.get(field.key)
    values[field.key] = column === undefined ? (field.sample ?? '') : (cells[column] ?? '')
  }
  return values
}

/** The column that holds recipient names, when the name field is matched. */
export function nameColumn(design: DesignDocument, mapping: FieldMapping): string | null {
  const field = design.fields.find((f) => f.role === 'name')
  return (field && mapping.columns.get(field.key)) ?? null
}

/** A short label for a row: its name, or the first non-empty cell. */
export function rowLabel(cells: RecipientCells, nameColumnName: string | null): string {
  const name = nameColumnName ? (cells[nameColumnName] ?? '').trim() : ''
  if (name) return name
  return (
    Object.values(cells)
      .find((value) => value.trim() !== '')
      ?.trim() ?? ''
  )
}
