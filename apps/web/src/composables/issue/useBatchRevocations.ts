import { shallowRef, type ShallowRef } from 'vue'
import type { RevocationReason, TeamApi } from '@certinova/directory-client'
import type { Batch, DataSource } from '@certinova/storage'
import {
  batchCertificates,
  revocable,
  revokedInBatch,
  type BatchCertificate,
} from '@/lib/signing/batch-revocations.ts'
import type { RevocationReader } from '@/lib/signing/revocations.ts'

export interface BatchCertificatesView {
  readonly certificates: readonly BatchCertificate[]
  /** base64url IDs on the signed revocation list. */
  readonly revoked: ReadonlySet<string>
}

export interface BatchRevocations {
  /** Revoked count per batch ID; null while it loads or when the list cannot be read. */
  readonly counts: ShallowRef<ReadonlyMap<string, number | null>>
  /** Owners and admins of a team with the directory. */
  canRevoke(): boolean
  refresh(batches: readonly Batch[]): Promise<void>
  view(batch: Batch): Promise<BatchCertificatesView>
  /** Revokes these certificates, or the whole batch when `ids` is null. Returns how many changed. */
  revoke(batch: Batch, ids: readonly Uint8Array[] | null, reason: RevocationReason): Promise<number>
  undo(batch: Batch, ids: readonly Uint8Array[]): Promise<number>
}

export interface BatchRevocationsDeps {
  readonly data: Pick<DataSource, 'batches'>
  readonly reader: RevocationReader | null
  readonly api: () => TeamApi | null
  readonly canRevoke: () => boolean
}

export function createBatchRevocations(deps: BatchRevocationsDeps): BatchRevocations {
  const counts = shallowRef<ReadonlyMap<string, number | null>>(new Map())
  let known: readonly Batch[] = []
  let generation = 0

  async function refresh(batches: readonly Batch[]): Promise<void> {
    known = batches
    const run = ++generation
    const reader = deps.reader
    const targets = batches.filter(revocable)
    if (!reader || targets.length === 0) {
      counts.value = new Map()
      return
    }
    const next = new Map<string, number | null>(
      targets.map((batch) => [batch.id, counts.value.get(batch.id) ?? null]),
    )
    counts.value = next
    await Promise.all(
      targets.map(async (batch) => {
        const count = await revokedInBatch(reader, deps.data.batches, batch).catch(() => null)
        if (run !== generation) return
        counts.value = new Map(counts.value).set(batch.id, count)
      }),
    )
  }

  function target(batch: Batch) {
    const api = deps.api()
    if (!api || !revocable(batch)) throw new Error('This batch cannot be revoked here.')
    return { api, keyId: batch.keyId }
  }

  async function changed(keyId: string): Promise<void> {
    deps.reader?.invalidate(keyId)
    await refresh(known)
  }

  return {
    counts,
    canRevoke: () => deps.canRevoke() && deps.api() !== null,
    refresh,
    async view(batch) {
      const reader = deps.reader
      const certificates = await batchCertificates(deps.data.batches, batch)
      const list = reader && revocable(batch) ? await reader.list(batch.keyId) : null
      const revoked = new Set(
        list ? certificates.filter((c) => list.has(c.id)).map((c) => c.idText) : [],
      )
      return { certificates, revoked }
    },
    async revoke(batch, ids, reason) {
      const { api, keyId } = target(batch)
      const all = ids ?? (await batchCertificates(deps.data.batches, batch)).map((c) => c.id)
      const result = await api.revocations.revoke(keyId, all, reason)
      await changed(keyId)
      return result.changed
    },
    async undo(batch, ids) {
      const { api, keyId } = target(batch)
      const result = await api.revocations.undo(keyId, ids)
      await changed(keyId)
      return result.changed
    },
  }
}
