import type { RevocationReason } from '@certinova/directory-client'
import { base64UrlEncode, decodeRecord, shortId } from '@certinova/record'
import type { Batch, BatchRow, BatchesRepository } from '@certinova/storage'
import { countRevoked, type RevocationReader } from './revocations.ts'

/** One issued certificate of a batch, from its stored record. */
export interface BatchCertificate {
  readonly position: number
  readonly name: string
  /** The record's 16-byte ID. */
  readonly id: Uint8Array
  /** base64url of the ID: the directory's certificate ID. */
  readonly idText: string
  readonly shortId: string
}

export const REASON_LABELS: Readonly<Record<RevocationReason, string>> = {
  unspecified: 'No reason given',
  issued_in_error: 'Issued in error',
  superseded: 'Replaced by a new certificate',
  withdrawn: 'Withdrawn',
  key_compromise: 'The signing key was compromised',
  fraud: 'Fraud',
}

/** Team verifiable batches whose rows are kept can be revoked and counted. */
export function revocable(batch: Batch): batch is Batch & { keyId: string } {
  return (
    batch.kind === 'verifiable' &&
    batch.keyId !== null &&
    batch.purgedAt === null &&
    batch.rowCount > 0
  )
}

export function certificatesOf(rows: readonly BatchRow[]): BatchCertificate[] {
  const out: BatchCertificate[] = []
  for (const row of rows) {
    if (!row.record) continue
    const decoded = decodeRecord(row.record)
    if (!decoded.ok) continue
    const id = decoded.value.id
    out.push({
      position: row.position,
      name: row.values['@name'] ?? '',
      id,
      idText: base64UrlEncode(id),
      shortId: shortId(id),
    })
  }
  return out
}

// Batch rows never change once issued, so their IDs are read once per page.
const cache = new Map<string, Promise<BatchCertificate[]>>()

export function batchCertificates(
  batches: Pick<BatchesRepository, 'rows'>,
  batch: Batch,
): Promise<BatchCertificate[]> {
  let found = cache.get(batch.id)
  if (!found) {
    found = (async () => {
      const rows: BatchRow[] = []
      for (;;) {
        const page = await batches.rows(batch.id, { offset: rows.length, limit: 1000 })
        rows.push(...page)
        if (page.length < 1000) return certificatesOf(rows)
      }
    })()
    cache.set(batch.id, found)
    found.catch(() => cache.delete(batch.id))
  }
  return found
}

/** How many of the batch's certificates are on its key's signed revocation list. */
export async function revokedInBatch(
  reader: RevocationReader,
  batches: Pick<BatchesRepository, 'rows'>,
  batch: Batch,
): Promise<number> {
  if (!revocable(batch)) return 0
  const [certificates, list] = await Promise.all([
    batchCertificates(batches, batch),
    reader.list(batch.keyId),
  ])
  return countRevoked(
    list,
    certificates.map((certificate) => certificate.id),
  )
}
