import type { BatchKind, BatchRow, BatchRowInput, RecipientValues } from '@certinova/storage'
import { buildVerifyUrl, decodeRecord, shortId } from '@certinova/render/record'
import type { GenerateRow, RecipientsCsvRow, RowOutcome } from '@/lib/generate/index.ts'

// Kept beside the field values. Field keys are letters, digits and underscores, never "@".
const EMAIL = '@email'
const FILE = '@file'
const NAME = '@name'

/** What a batch keeps per issued row: field values, the file name, email, and the record. */
export function toBatchRows(
  outcomes: readonly RowOutcome[],
  rowAt: (index: number) => GenerateRow | undefined,
): BatchRowInput[] {
  const out: BatchRowInput[] = []
  for (const outcome of outcomes) {
    const row = rowAt(outcome.index)
    if (outcome.status !== 'ok' || !row) continue
    const values: RecipientValues = {
      ...row.values,
      [FILE]: outcome.fileName,
      [NAME]: outcome.name,
    }
    if (outcome.email) values[EMAIL] = outcome.email
    out.push({
      values,
      record: outcome.record?.cbor ?? null,
      signature: outcome.record?.signature ?? null,
    })
  }
  return out
}

export interface StoredBatchRow {
  readonly row: GenerateRow
  readonly name: string
  readonly fileName: string
}

/** A stored row as a generate row: download again reuses its record byte for byte. */
export function fromBatchRow(row: BatchRow, number: number): StoredBatchRow {
  const values: Record<string, string> = {}
  for (const [key, value] of Object.entries(row.values)) {
    if (!key.startsWith('@')) values[key] = value
  }
  const email = row.values[EMAIL]
  return {
    row: {
      number,
      values,
      ...(email && { email }),
      ...(row.record && row.signature
        ? { stored: { record: row.record, signature: row.signature } }
        : {}),
    },
    name: row.values[NAME] ?? '',
    fileName: row.values[FILE] ?? '',
  }
}

/** CSV rows for a stored batch: file names as issued, verify links rebuilt from the records. */
export function batchCsvRows(
  rows: readonly BatchRow[],
  kind: BatchKind,
  origin: string,
): RecipientsCsvRow[] {
  return rows.map((stored, index) => {
    const { row, name, fileName } = fromBatchRow(stored, index + 1)
    const csv: { -readonly [K in keyof RecipientsCsvRow]: RecipientsCsvRow[K] } = { name, fileName }
    if (row.email) csv.email = row.email
    if (row.stored) {
      const decoded = decodeRecord(row.stored.record)
      if (decoded.ok) csv.shortId = shortId(decoded.value.id)
      if (kind === 'verifiable') {
        csv.verifyUrl = buildVerifyUrl(origin, {
          cbor: row.stored.record,
          signature: row.stored.signature,
        })
      }
    }
    return csv
  })
}

/** True when every row can be drawn again without signing: verifiable batches need their records. */
export function canRedraw(kind: BatchKind, rows: readonly GenerateRow[]): boolean {
  return kind === 'plain' || rows.every((row) => row.stored !== undefined)
}
