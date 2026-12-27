import { fromEpochDays, shortId, type CertificateRecord } from '@certinova/record'
import type { DesignDocument, RowValues, SystemValues } from '@certinova/render'

/** Row value of photo fields. The resolver answers it with a neutral placeholder picture. */
export const PHOTO_PLACEHOLDER = 'certinova:photo-placeholder'
/** Drawn in the name's place while a privacy-mode name is hidden. */
export const HIDDEN_NAME = 'Name hidden'

/**
 * The row the generator drew, rebuilt from the record: the name, then each field's signed value.
 * Photos are never published, so photo fields get the placeholder.
 */
export function recordRow(
  design: DesignDocument,
  record: CertificateRecord,
  shownName: string | null,
): RowValues {
  const photoFields = new Set(
    design.elements.flatMap((element) => (element.type === 'photo' ? [element.field] : [])),
  )
  const name = record.recipient.kind === 'name' ? record.recipient.name : (shownName ?? HIDDEN_NAME)
  const row: Record<string, string> = {}
  for (const field of design.fields) {
    if (field.role === 'name') row[field.key] = name
    else if (photoFields.has(field.key)) row[field.key] = PHOTO_PLACEHOLDER
    else row[field.key] = record.fields[field.key] ?? ''
  }
  return row
}

/** Short ID and dates, as the generator prints them for a signed record. */
export function recordSystem(record: CertificateRecord): SystemValues {
  return {
    shortId: shortId(record.id),
    issueDate: fromEpochDays(record.issuedOn),
    expiryDate: record.expiresOn === undefined ? null : fromEpochDays(record.expiresOn),
  }
}

/** Field labels by key, for the details list. */
export function fieldLabels(design: DesignDocument): Record<string, string> {
  return Object.fromEntries(design.fields.map((field) => [field.key, field.label]))
}
