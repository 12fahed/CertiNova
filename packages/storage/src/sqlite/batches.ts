import type { BatchesRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import type { SqlExecutor, SqlParams } from '../sql/driver.ts'
import type {
  Batch,
  BatchKind,
  BatchRow,
  BatchRowInput,
  BatchStatus,
  Page,
  RecipientValues,
} from '../types.ts'
import { fromJson, pageClause, requireStringMap, toJson, type Context } from './context.ts'
import { requireDesign } from './designs.ts'
import { snapshotDesign } from './design-versions.ts'
import { requireProject, touchProject } from './projects.ts'
import { requireList } from './recipients.ts'

export const BATCH_KINDS: readonly BatchKind[] = ['plain', 'sample', 'verifiable']
export const BATCH_STATUSES: readonly BatchStatus[] = [
  'draft',
  'issuing',
  'issued',
  'failed',
  'cancelled',
]
const MAX_RECORD_BYTES = 64 * 1024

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
}

interface BatchRowDbRow {
  id: string
  batch_id: string
  position: number
  values: string
  record: Uint8Array | null
  signature: Uint8Array | null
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

function requireStatus(status: unknown): BatchStatus {
  if (!BATCH_STATUSES.includes(status as BatchStatus)) throw invalid('Unknown batch status')
  return status as BatchStatus
}

function optionalBytes(value: unknown, what: string): Uint8Array | null {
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
  }): Promise<Batch> {
    if (!BATCH_KINDS.includes(input.kind)) throw invalid('Unknown batch kind')
    const status = requireStatus(input.status ?? 'draft')
    const rows = rowValues(input.rows ?? [])
    return this.#db.transaction(async (tx) => {
      const project = await requireProject(tx, input.projectId)
      const designId = input.designId ?? null
      const listId = input.recipientListId ?? null
      const keyId = input.keyId ?? null
      let versionId: string | null = null
      if (designId !== null) {
        const design = await requireDesign(tx, designId)
        if (design.projectId !== project.id) throw invalid('Design is in another project')
        versionId = (await snapshotDesign(tx, this.#ctx, designId, 'issue')).id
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
           kind, status, row_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, project.id, designId, versionId, listId, keyId, input.kind, status, 0, now, now],
      )
      await this.#insertRows(tx, id, rows)
      await touchProject(tx, project.id, now)
      return requireBatch(tx, id)
    })
  }

  async addRows(batchId: string, rows: BatchRowInput[]): Promise<Batch> {
    const values = rowValues(rows)
    return this.#db.transaction(async (tx) => {
      await requireBatch(tx, batchId)
      await this.#insertRows(tx, batchId, values)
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

  async delete(id: string): Promise<void> {
    await this.#db.run('DELETE FROM batches WHERE id = ?', [id])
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
