import { shortId, type CertificateRecord } from '@certinova/record'

export interface DetailRow {
  readonly label: string
  readonly value: string
  readonly kind?: 'mono'
  /** Full value, e.g. the whole key ID behind a shortened one. */
  readonly title?: string
}

/** "course_name" → "Course name": a label until the published design gives the real one. */
export function labelFromKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key
}

/** "a1b2c3d4…e5f6": key IDs are long and only need to be told apart. */
export function shortKeyId(keyId: string): string {
  return keyId.length > 12 ? `${keyId.slice(0, 8)}…${keyId.slice(-4)}` : keyId
}

export interface DetailsInput {
  readonly record: CertificateRecord
  readonly keyId: string
  /** Field labels from the published design, when it loaded. */
  readonly labels: Readonly<Record<string, string>> | null
  readonly day: (value: number) => string
}

/** Rows of the details list, in the order of the mockup. "Issued by" is drawn separately. */
export function detailRows(input: DetailsInput): { before: DetailRow[]; after: DetailRow[] } {
  const { record, labels, day } = input
  const before: DetailRow[] = [{ label: 'Project', value: record.project }]
  for (const [key, value] of Object.entries(record.fields)) {
    before.push({ label: labels?.[key] ?? labelFromKey(key), value })
  }
  const after: DetailRow[] = [{ label: 'Issued on', value: day(record.issuedOn) }]
  if (record.expiresOn !== undefined) {
    after.push({ label: 'Expires on', value: day(record.expiresOn) })
  }
  after.push({ label: 'Certificate ID', value: shortId(record.id), kind: 'mono' })
  after.push({
    label: 'Signing key',
    value: shortKeyId(input.keyId),
    kind: 'mono',
    title: input.keyId,
  })
  return { before, after }
}
