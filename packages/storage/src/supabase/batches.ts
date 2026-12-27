import type { BatchesRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import {
  BATCH_KINDS,
  optionalBytes as requireRecordBytes,
  optionsJson,
  requirePhotoIds,
  requireStatus,
} from '../sqlite/batches.ts'
import { requireStringMap } from '../sqlite/context.ts'
import type {
  Batch,
  BatchKind,
  BatchPhoto,
  BatchRow,
  BatchRowInput,
  BatchStatus,
  JsonValue,
  Page,
} from '../types.ts'
import { optionalBytea } from './bytea.ts'
import type { Json } from './database.types.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { toBatch, toBatchPhoto, toBatchRow } from './mappers.ts'
import { readPages } from './paging.ts'
import type { TeamScope } from './scope.ts'

/** Rows per request. Records and signatures are at most 64 KiB each, usually far less. */
export const BATCH_CHUNK_ROWS = 1000
const BATCH_CHUNK_CHARS = 4 * 1024 * 1024
const KEY_ID = /^[0-9a-f]{16}$/

/** Directory key IDs are 16 lower-case hex characters (`SHA-256(public key)[0..8]`). */
export function requireKeyId(keyId: string | null | undefined): string | null {
  if (keyId === undefined || keyId === null) return null
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) {
    throw invalid('Key IDs are 16 lower-case hex characters')
  }
  return keyId
}

interface RowJson {
  values: Record<string, string>
  record: string | null
  signature: string | null
}

function rowJson(rows: readonly BatchRowInput[]): RowJson[] {
  if (!Array.isArray(rows)) throw invalid('Rows must be a list')
  return rows.map((row) => ({
    values: { ...requireStringMap(row.values, 'Row values') },
    record: optionalBytea(requireRecordBytes(row.record, 'Record')),
    signature: optionalBytea(requireRecordBytes(row.signature, 'Signature')),
  }))
}

/** Splits rows into requests by count and by size. */
export function chunkRows(rows: readonly RowJson[]): RowJson[][] {
  const out: RowJson[][] = []
  let current: RowJson[] = []
  let chars = 0
  for (const row of rows) {
    const size = (row.record?.length ?? 0) + (row.signature?.length ?? 0) + 200
    if (
      current.length &&
      (current.length >= BATCH_CHUNK_ROWS || chars + size > BATCH_CHUNK_CHARS)
    ) {
      out.push(current)
      current = []
      chars = 0
    }
    current.push(row)
    chars += size
  }
  if (current.length || !out.length) out.push(current)
  return out
}

export class TeamBatches implements BatchesRepository {
  readonly #scope: TeamScope

  constructor(scope: TeamScope) {
    this.#scope = scope
  }

  async list(projectId: string): Promise<Batch[]> {
    const rows = await readPages((from, to) =>
      this.#scope.client
        .from('batches')
        .select()
        .eq('project_id', projectId)
        .eq('team_id', this.#scope.teamId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    )
    return rows.map(toBatch)
  }

  async get(id: string): Promise<Batch | null> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('batches')
        .select()
        .eq('id', id)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    return row ? toBatch(row) : null
  }

  /**
   * One transaction when the rows fit in one request (`BATCH_CHUNK_ROWS`). Larger batches are
   * created as `issuing`, filled chunk by chunk, then given their status; if a chunk fails, the
   * batch is deleted (best effort) and the error rethrown. Owners and admins only.
   */
  async create(input: {
    projectId: string
    kind: BatchKind
    status?: BatchStatus
    designId?: string | null
    recipientListId?: string | null
    keyId?: string | null
    rows?: BatchRowInput[]
    photoIds?: string[]
    options?: JsonValue | null
  }): Promise<Batch> {
    if (!BATCH_KINDS.includes(input.kind)) throw invalid('Unknown batch kind')
    const status = requireStatus(input.status ?? 'draft')
    const options = optionsJson(input.options)
    const keyId = requireKeyId(input.keyId)
    const [first = [], ...rest] = chunkRows(rowJson(input.rows ?? []))
    const photoIds = requirePhotoIds(input.photoIds)
    const args = {
      id: this.#scope.newId(),
      project_id: input.projectId,
      kind: input.kind,
      status: rest.length && !['draft', 'issuing'].includes(status) ? 'issuing' : status,
      ...(input.designId ? { design_id: input.designId } : {}),
      ...(input.recipientListId ? { recipient_list_id: input.recipientListId } : {}),
      ...(keyId ? { key_id: keyId } : {}),
      ...(options === null ? {} : { options: JSON.parse(options) as Json }),
      rows: first as unknown as Json,
      photo_ids: photoIds,
    }
    let batch = toBatch(unwrap(await this.#scope.client.rpc('create_batch', args), 'Project'))
    if (!rest.length) return batch
    try {
      for (const part of rest) batch = await this.#addRows(batch.id, part, [])
      if (batch.status !== status) batch = await this.setStatus(batch.id, status)
      return batch
    } catch (error) {
      await this.delete(batch.id).catch(() => undefined)
      throw error
    }
  }

  async addRows(batchId: string, rows: BatchRowInput[], photoIds?: string[]): Promise<Batch> {
    const parts = chunkRows(rowJson(rows))
    const ids = requirePhotoIds(photoIds)
    let batch: Batch | null = null
    for (const [index, part] of parts.entries()) {
      batch = await this.#addRows(batchId, part, index === 0 ? ids : [])
    }
    return batch!
  }

  async setStatus(batchId: string, status: BatchStatus): Promise<Batch> {
    const rows = unwrap(
      await this.#scope.client
        .from('batches')
        .update({ status: requireStatus(status) })
        .eq('id', batchId)
        .eq('team_id', this.#scope.teamId)
        .select(),
    )
    if (!rows[0]) throw await this.#scope.missing('batches', batchId, 'Batch')
    return toBatch(rows[0])
  }

  async rows(batchId: string, page?: Page): Promise<BatchRow[]> {
    const rows = await readPages(
      (from, to) =>
        this.#scope.client
          .from('batch_rows')
          .select()
          .eq('batch_id', batchId)
          .eq('team_id', this.#scope.teamId)
          .order('position')
          .order('id')
          .range(from, to),
      page,
    )
    return rows.map(toBatchRow)
  }

  async photos(batchId: string): Promise<BatchPhoto[]> {
    const rows = await readPages((from, to) =>
      this.#scope.client
        .from('batch_photos')
        .select()
        .eq('batch_id', batchId)
        .eq('team_id', this.#scope.teamId)
        .order('file_key')
        .range(from, to),
    )
    return rows.map(toBatchPhoto)
  }

  async photoBytes(batchId: string, fileKey: string): Promise<Uint8Array> {
    const row = unwrapNullable(
      await this.#scope.client
        .from('batch_photos')
        .select('sha256')
        .eq('batch_id', batchId)
        .eq('file_key', fileKey)
        .eq('team_id', this.#scope.teamId)
        .maybeSingle(),
    )
    if (!row) throw notFound('Batch photo', `${batchId}/${fileKey}`)
    return this.#scope.files.read(row.sha256, 'Batch photo')
  }

  async delete(id: string): Promise<void> {
    const released = unwrap(await this.#scope.client.rpc('delete_batch', { batch_id: id }))
    await this.#scope.files.removeObjects(released as string[])
  }

  async #addRows(batchId: string, rows: RowJson[], photoIds: string[]): Promise<Batch> {
    const row = unwrap(
      await this.#scope.client.rpc('add_batch_rows', {
        batch_id: batchId,
        rows: rows as unknown as Json,
        photo_ids: photoIds,
      }),
      'Batch',
    )
    if (!row.id) throw notFound('Batch', batchId)
    return toBatch(row)
  }
}
