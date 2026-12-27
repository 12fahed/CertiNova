import type { WorkspacesRepository } from '../data-source.ts'
import { notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Workspace } from '../types.ts'
import { chunks, placeholders, requireName, type Context } from './context.ts'

interface WorkspaceRow {
  id: string
  name: string
  created_at: number
  updated_at: number
}

export function toWorkspace(row: WorkspaceRow): Workspace {
  return { id: row.id, name: row.name, createdAt: row.created_at, updatedAt: row.updated_at }
}

export async function requireWorkspace(db: SqlExecutor, id: string): Promise<Workspace> {
  const row = await db.get<WorkspaceRow>('SELECT * FROM workspaces WHERE id = ?', [id])
  if (!row) throw notFound('Workspace', id)
  return toWorkspace(row)
}

const UNUSED_BLOB = `NOT EXISTS (SELECT 1 FROM assets WHERE assets.sha256 = asset_blobs.sha256)
  AND NOT EXISTS (SELECT 1 FROM recipient_photos WHERE recipient_photos.sha256 = asset_blobs.sha256)
  AND NOT EXISTS (SELECT 1 FROM batch_photos WHERE batch_photos.sha256 = asset_blobs.sha256)`

/**
 * Removes blobs that no asset, recipient photo or batch photo uses any more.
 * With `candidates`, only those hashes are checked.
 */
export async function collectUnusedBlobs(
  db: SqlExecutor,
  candidates?: Iterable<string>,
): Promise<void> {
  if (!candidates) {
    await db.run(`DELETE FROM asset_blobs WHERE ${UNUSED_BLOB}`)
    return
  }
  for (const part of chunks([...new Set(candidates)])) {
    await db.run(
      `DELETE FROM asset_blobs WHERE sha256 IN (${placeholders(part.length)}) AND ${UNUSED_BLOB}`,
      part,
    )
  }
}

export class SqliteWorkspaces implements WorkspacesRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(): Promise<Workspace[]> {
    const rows = await this.#db.all<WorkspaceRow>(
      'SELECT * FROM workspaces ORDER BY created_at, id',
    )
    return rows.map(toWorkspace)
  }

  async get(id: string): Promise<Workspace | null> {
    const row = await this.#db.get<WorkspaceRow>('SELECT * FROM workspaces WHERE id = ?', [id])
    return row ? toWorkspace(row) : null
  }

  async create(input: { name: string }): Promise<Workspace> {
    const now = this.#ctx.now()
    const workspace: Workspace = {
      id: this.#ctx.newId(),
      name: requireName(input.name),
      createdAt: now,
      updatedAt: now,
    }
    await this.#db.run(
      'INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
      [workspace.id, workspace.name, now, now],
    )
    return workspace
  }

  async rename(id: string, name: string): Promise<Workspace> {
    const { changes } = await this.#db.run(
      'UPDATE workspaces SET name = ?, updated_at = ? WHERE id = ?',
      [requireName(name), this.#ctx.now(), id],
    )
    if (!changes) throw notFound('Workspace', id)
    return requireWorkspace(this.#db, id)
  }

  async delete(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx.run('DELETE FROM workspaces WHERE id = ?', [id])
      await collectUnusedBlobs(tx)
    })
  }
}
