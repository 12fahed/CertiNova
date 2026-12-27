import type { BatchesRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import type { SqlExecutor, SqlParams } from '../sql/driver.ts'
import type {
  Batch,
  BatchKind,
  BatchPhoto,
  BatchRow,
  BatchRowInput,
  BatchStatus,
  JsonValue,
  Page,
  RecipientValues,
} from '../types.ts'
import {
  chunks,
  fromJson,
  pageClause,
  placeholders,
  requireStringMap,
  toJson,
  type Context,
} from './context.ts'
import { requireDesign } from './designs.ts'
import { versionForIssue } from './design-versions.ts'
import { requireProject, touchProject } from './projects.ts'
import { requireList } from './recipients.ts'
import { collectUnusedBlobs } from './workspaces.ts'

export const BATCH_KINDS: readonly BatchKind[] = ['plain', 'sample', 'verifiable']
export const BATCH_STATUSES: readonly BatchStatus[] = [
  'draft',
  'issuing',
  'issued',
  'failed',
  'cancelled',
]
const MAX_RECORD_BYTES = 64 * 1024
const MAX_OPTIONS_LENGTH = 64 * 1024

interface BatchDbRow {
  id: string
  project_id: string
  design_id: string | null
  design_version_id: string | null
  recipient_list_id: string | null
  key_id: string | null
  kind: BatchKind
  status: BatchStatus
  row_count: number
  created_at: number
  updated_at: number
  purged_at: number | null
  options: string | null
}

interface BatchRowDbRow {
  id: string
  batch_id: string
  position: number
  values: string
  record: Uint8Array | null
  signature: Uint8Array | null
}

interface BatchPhotoDbRow {
  batch_id: string
  file_key: string
  file_name: string
  mime: string
  size: number
  width: number
  height: number
  sha256: string
}

const BATCH_PHOTO_COLUMNS = 'batch_id, file_key, file_name, mime, size, width, height, sha256'

function toBatchPhoto(row: BatchPhotoDbRow): BatchPhoto {
  return {
    batchId: row.batch_id,
    fileKey: row.file_key,
    fileName: row.file_name,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
  }
}

/** Drops a batch's photo references and frees bytes nothing else uses. */
export async function deleteBatchPhotos(tx: SqlExecutor, batchId: string): Promise<number> {
  const hashes = await batchPhotoHashes(tx, batchId)
  const { changes } = await tx.run('DELETE FROM batch_photos WHERE batch_id = ?', [batchId])
  await collectUnusedBlobs(tx, hashes)
  return changes
}

async function batchPhotoHashes(tx: SqlExecutor, batchId: string): Promise<string[]> {
  const rows = await tx.all<{ sha256: string }>(
    'SELECT DISTINCT sha256 FROM batch_photos WHERE batch_id = ?',
    [batchId],
  )
  return rows.map((row) => row.sha256)
}

export function requirePhotoIds(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) {
    throw invalid('Photo IDs must be a list of IDs')
  }
  return [...new Set(value as string[])]
}

function toBatch(row: BatchDbRow): Batch {
  return {
    id: row.id,
    projectId: row.project_id,
    designId: row.design_id,
    designVersionId: row.design_version_id,
    recipientListId: row.recipient_list_id,
    keyId: row.key_id,
    kind: row.kind,
    status: row.status,
    rowCount: row.row_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    purgedAt: row.purged_at,
    options: row.options === null ? null : fromJson(row.options),
  }
}

function toBatchRow(row: BatchRowDbRow): BatchRow {
  return {
    id: row.id,
    batchId: row.batch_id,
    position: row.position,
    values: fromJson<RecipientValues>(row.values),
    record: row.record,
    signature: row.signature,
  }
}

async function requireBatch(db: SqlExecutor, id: string): Promise<Batch> {
  const row = await db.get<BatchDbRow>('SELECT * FROM batches WHERE id = ?', [id])
  if (!row) throw notFound('Batch', id)
  return toBatch(row)
}

export function requireStatus(status: unknown): BatchStatus {
  if (!BATCH_STATUSES.includes(status as BatchStatus)) throw invalid('Unknown batch status')
  return status as BatchStatus
}

export function optionsJson(value: JsonValue | null | undefined): string | null {
  if (value == null) return null
  const text = toJson(value, 'Batch options')
  if (text.length > MAX_OPTIONS_LENGTH) throw invalid('Batch options are too large')
  return text
}

export function optionalBytes(value: unknown, what: string): Uint8Array | null {
  if (value == null) return null
  if (!(value instanceof Uint8Array)) throw invalid(`${what} must be a Uint8Array`)
  if (value.byteLength > MAX_RECORD_BYTES) throw invalid(`${what} is too large`)
  return value
}

export class SqliteBatches implements BatchesRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(projectId: string): Promise<Batch[]> {
    const rows = await this.#db.all<BatchDbRow>(
      'SELECT * FROM batches WHERE project_id = ? ORDER BY created_at DESC, id DESC',
      [projectId],
    )
    return rows.map(toBatch)
  }

  async get(id: string): Promise<Batch | null> {
    const row = await this.#db.get<BatchDbRow>('SELECT * FROM batches WHERE id = ?', [id])
    return row ? toBatch(row) : null
  }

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
    const rows = rowValues(input.rows ?? [])
    const photoIds = requirePhotoIds(input.photoIds)
    return this.#db.transaction(async (tx) => {
      const project = await requireProject(tx, input.projectId)
      const designId = input.designId ?? null
      const listId = input.recipientListId ?? null
      const keyId = input.keyId ?? null
      let versionId: string | null = null
      if (designId !== null) {
        const design = await requireDesign(tx, designId)
        if (design.projectId !== project.id) throw invalid('Design is in another project')
        versionId = await versionForIssue(tx, this.#ctx, designId)
      }
      if (listId !== null && (await requireList(tx, listId)).projectId !== project.id) {
        throw invalid('Recipient list is in another project')
      }
      if (keyId !== null) {
        const key = await tx.get<{ workspace_id: string }>(
          'SELECT workspace_id FROM keys WHERE id = ?',
          [keyId],
        )
        if (!key) throw notFound('Key', keyId)
        if (key.workspace_id !== project.workspaceId) throw invalid('Key is in another workspace')
      }
      const now = this.#ctx.now()
      const id = this.#ctx.newId()
      await tx.run(
        `INSERT INTO batches (id, project_id, design_id, design_version_id, recipient_list_id, key_id,
           kind, status, row_count, created_at, updated_at, options)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          project.id,
          designId,
          versionId,
          listId,
          keyId,
          input.kind,
          status,
          0,
          now,
          now,
          options,
        ],
      )
      await this.#insertRows(tx, id, rows)
      await this.#linkPhotos(tx, id, project.id, photoIds)
      await touchProject(tx, project.id, now)
      return requireBatch(tx, id)
    })
  }

  async addRows(batchId: string, rows: BatchRowInput[], photoIds?: string[]): Promise<Batch> {
    const values = rowValues(rows)
    const ids = requirePhotoIds(photoIds)
    return this.#db.transaction(async (tx) => {
      const batch = await requireBatch(tx, batchId)
      await this.#insertRows(tx, batchId, values)
      await this.#linkPhotos(tx, batchId, batch.projectId, ids)
      return requireBatch(tx, batchId)
    })
  }

  async setStatus(batchId: string, status: BatchStatus): Promise<Batch> {
    const { changes } = await this.#db.run(
      'UPDATE batches SET status = ?, updated_at = ? WHERE id = ?',
      [requireStatus(status), this.#ctx.now(), batchId],
    )
    if (!changes) throw notFound('Batch', batchId)
    return requireBatch(this.#db, batchId)
  }

  async rows(batchId: string, page?: Page): Promise<BatchRow[]> {
    const { sql, params } = pageClause(page)
    const rows = await this.#db.all<BatchRowDbRow>(
      `SELECT * FROM batch_rows WHERE batch_id = ? ORDER BY position, id ${sql}`,
      [batchId, ...params],
    )
    return rows.map(toBatchRow)
  }

  async photos(batchId: string): Promise<BatchPhoto[]> {
    const rows = await this.#db.all<BatchPhotoDbRow>(
      `SELECT ${BATCH_PHOTO_COLUMNS} FROM batch_photos WHERE batch_id = ? ORDER BY file_key`,
      [batchId],
    )
    return rows.map(toBatchPhoto)
  }

  async photoBytes(batchId: string, fileKey: string): Promise<Uint8Array> {
    const row = await this.#db.get<{ data: Uint8Array }>(
      `SELECT asset_blobs.data FROM batch_photos JOIN asset_blobs USING (sha256)
       WHERE batch_photos.batch_id = ? AND batch_photos.file_key = ?`,
      [batchId, fileKey],
    )
    if (!row) throw notFound('Batch photo', `${batchId}/${fileKey}`)
    return row.data
  }

  async delete(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      const hashes = await batchPhotoHashes(tx, id)
      await tx.run('DELETE FROM batches WHERE id = ?', [id])
      await collectUnusedBlobs(tx, hashes)
    })
  }

  // References the list photos' bytes; nothing is copied.
  async #linkPhotos(
    tx: SqlExecutor,
    batchId: string,
    projectId: string,
    photoIds: readonly string[],
  ): Promise<void> {
    for (const part of chunks(photoIds)) {
      const found = await tx.all<{ id: string; project_id: string }>(
        `SELECT recipient_photos.id, recipient_lists.project_id FROM recipient_photos
         JOIN recipient_lists ON recipient_lists.id = recipient_photos.list_id
         WHERE recipient_photos.id IN (${placeholders(part.length)})`,
        part,
      )
      if (found.length !== part.length) {
        const known = new Set(found.map((row) => row.id))
        throw notFound(
          'Recipient photo',
          part.find((id) => !known.has(id))!,
        )
      }
      if (found.some((row) => row.project_id !== projectId)) {
        throw invalid('Photo is in another project')
      }
      await tx.run(
        `INSERT INTO batch_photos (${BATCH_PHOTO_COLUMNS})
         SELECT ?, file_key, file_name, mime, size, width, height, sha256 FROM recipient_photos
         WHERE id IN (${placeholders(part.length)}) ORDER BY file_key, id
         ON CONFLICT (batch_id, file_key) DO NOTHING`,
        [batchId, ...part],
      )
    }
  }

  async #insertRows(tx: SqlExecutor, batchId: string, rows: RowValues[]): Promise<void> {
    if (!rows.length) return
    const next = await tx.get<{ next: number }>(
      'SELECT row_count AS next FROM batches WHERE id = ?',
      [batchId],
    )
    const start = next?.next ?? 0
    const params: SqlParams[] = rows.map((row, index) => [
      this.#ctx.newId(),
      batchId,
      start + index,
      row.values,
      row.record,
      row.signature,
    ])
    await tx.runMany(
      'INSERT INTO batch_rows (id, batch_id, position, "values", record, signature) VALUES (?, ?, ?, ?, ?, ?)',
      params,
    )
    await tx.run('UPDATE batches SET row_count = row_count + ?, updated_at = ? WHERE id = ?', [
      rows.length,
      this.#ctx.now(),
      batchId,
    ])
  }
}

interface RowValues {
  values: string
  record: Uint8Array | null
  signature: Uint8Array | null
}

function rowValues(rows: readonly BatchRowInput[]): RowValues[] {
  if (!Array.isArray(rows)) throw invalid('Rows must be a list')
  return rows.map((row) => ({
    values: toJson(requireStringMap(row.values, 'Row values')),
    record: optionalBytes(row.record, 'Record'),
    signature: optionalBytes(row.signature, 'Signature'),
  }))
}
