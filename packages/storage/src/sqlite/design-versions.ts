import type { DesignVersionsRepository } from '../data-source.ts'
import { StorageError, notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type {
  Design,
  DesignDocument,
  DesignVersion,
  DesignVersionReason,
  DesignVersionSummary,
} from '../types.ts'
import { fromJson, requireName, type Context } from './context.ts'
import { requireDesign } from './designs.ts'

/** Versions kept per design. Versions that a batch uses are kept as well. */
export const MAX_DESIGN_VERSIONS = 20

interface VersionRow {
  id: string
  design_id: string
  number: number
  reason: DesignVersionReason
  label: string | null
  created_at: number
  pinned: number
  document?: string
}

const SUMMARY_COLUMNS = `id, design_id, number, reason, label, created_at,
  EXISTS (SELECT 1 FROM batches WHERE batches.design_version_id = design_versions.id) AS pinned`

function toSummary(row: VersionRow): DesignVersionSummary {
  return {
    id: row.id,
    designId: row.design_id,
    number: row.number,
    reason: row.reason,
    label: row.label,
    createdAt: row.created_at,
    pinned: row.pinned === 1,
  }
}

async function requireSummary(db: SqlExecutor, id: string): Promise<DesignVersionSummary> {
  const row = await db.get<VersionRow>(
    `SELECT ${SUMMARY_COLUMNS} FROM design_versions WHERE id = ?`,
    [id],
  )
  if (!row) throw notFound('Design version', id)
  return toSummary(row)
}

/** Snapshots the design's current document and prunes old versions. Run inside a transaction. */
export async function snapshotDesign(
  tx: SqlExecutor,
  ctx: Context,
  designId: string,
  reason: DesignVersionReason,
  label: string | null = null,
): Promise<DesignVersionSummary> {
  const row = await tx.get<{ document: string; next: number }>(
    `SELECT document,
       (SELECT coalesce(max(number), 0) + 1 FROM design_versions WHERE design_id = designs.id) AS next
     FROM designs WHERE id = ?`,
    [designId],
  )
  if (!row) throw notFound('Design', designId)
  const id = ctx.newId()
  await tx.run(
    'INSERT INTO design_versions (id, design_id, number, reason, label, document, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, designId, row.next, reason, label, row.document, ctx.now()],
  )
  await pruneVersions(tx, designId)
  return requireSummary(tx, id)
}

/**
 * The version a batch should use: the newest one when it holds the design's current document,
 * whatever its reason, or else a new `issue` snapshot. Run inside a transaction.
 */
export async function versionForIssue(
  tx: SqlExecutor,
  ctx: Context,
  designId: string,
): Promise<string> {
  const row = await tx.get<{ id: string | null; same: number | null }>(
    `SELECT latest.id, latest.document = designs.document AS same
     FROM designs
     LEFT JOIN (SELECT id, document FROM design_versions WHERE design_id = ?1
                ORDER BY number DESC LIMIT 1) AS latest ON 1
     WHERE designs.id = ?1`,
    [designId],
  )
  if (!row) throw notFound('Design', designId)
  if (row.id !== null && row.same === 1) return row.id
  return (await snapshotDesign(tx, ctx, designId, 'issue')).id
}

export async function pruneVersions(tx: SqlExecutor, designId: string): Promise<void> {
  await tx.run(
    `DELETE FROM design_versions
     WHERE design_id = ?1
       AND id NOT IN (
         SELECT id FROM design_versions WHERE design_id = ?1 ORDER BY number DESC LIMIT ?2
       )
       AND NOT EXISTS (SELECT 1 FROM batches WHERE batches.design_version_id = design_versions.id)`,
    [designId, MAX_DESIGN_VERSIONS],
  )
}

export class SqliteDesignVersions implements DesignVersionsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(designId: string): Promise<DesignVersionSummary[]> {
    const rows = await this.#db.all<VersionRow>(
      `SELECT ${SUMMARY_COLUMNS} FROM design_versions WHERE design_id = ? ORDER BY number DESC`,
      [designId],
    )
    return rows.map(toSummary)
  }

  async get(id: string): Promise<DesignVersion | null> {
    const row = await this.#db.get<VersionRow & { document: string }>(
      `SELECT ${SUMMARY_COLUMNS}, document FROM design_versions WHERE id = ?`,
      [id],
    )
    if (!row) return null
    return { ...toSummary(row), document: fromJson<DesignDocument>(row.document) }
  }

  async save(
    designId: string,
    input: { label?: string | null } = {},
  ): Promise<DesignVersionSummary> {
    const label = input.label == null ? null : requireName(input.label, 'Label')
    return this.#db.transaction((tx) => snapshotDesign(tx, this.#ctx, designId, 'manual', label))
  }

  async restore(versionId: string): Promise<Design> {
    return this.#db.transaction(async (tx) => {
      const version = await tx.get<{ design_id: string; document: string }>(
        'SELECT design_id, document FROM design_versions WHERE id = ?',
        [versionId],
      )
      if (!version) throw notFound('Design version', versionId)
      await snapshotDesign(tx, this.#ctx, version.design_id, 'restore')
      await tx.run('UPDATE designs SET document = ?, updated_at = ? WHERE id = ?', [
        version.document,
        this.#ctx.now(),
        version.design_id,
      ])
      return requireDesign(tx, version.design_id)
    })
  }

  async rename(versionId: string, label: string | null): Promise<DesignVersionSummary> {
    const value = label === null ? null : requireName(label, 'Label')
    const { changes } = await this.#db.run('UPDATE design_versions SET label = ? WHERE id = ?', [
      value,
      versionId,
    ])
    if (!changes) throw notFound('Design version', versionId)
    return requireSummary(this.#db, versionId)
  }

  async delete(versionId: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      const version = await requireSummary(tx, versionId)
      if (version.pinned) {
        throw new StorageError('conflict', 'A batch uses this version, so it cannot be deleted')
      }
      await tx.run('DELETE FROM design_versions WHERE id = ?', [versionId])
    })
  }
}
