import type { FoldersRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Folder } from '../types.ts'
import { requireName, type Context } from './context.ts'
import { collectUnusedBlobs, requireWorkspace } from './workspaces.ts'

interface FolderRow {
  id: string
  workspace_id: string
  parent_id: string | null
  name: string
  created_at: number
  updated_at: number
}

function toFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    parentId: row.parent_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function requireFolder(db: SqlExecutor, id: string): Promise<Folder> {
  const row = await db.get<FolderRow>('SELECT * FROM folders WHERE id = ?', [id])
  if (!row) throw notFound('Folder', id)
  return toFolder(row)
}

/** Checks that the folder exists in the workspace. `null` means the top level. */
export async function requireFolderIn(
  db: SqlExecutor,
  workspaceId: string,
  folderId: string | null,
): Promise<void> {
  if (folderId === null) return
  const folder = await requireFolder(db, folderId)
  if (folder.workspaceId !== workspaceId) throw invalid('Folder is in another workspace')
}

export class SqliteFolders implements FoldersRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(workspaceId: string): Promise<Folder[]> {
    const rows = await this.#db.all<FolderRow>(
      'SELECT * FROM folders WHERE workspace_id = ? ORDER BY name COLLATE NOCASE, id',
      [workspaceId],
    )
    return rows.map(toFolder)
  }

  async get(id: string): Promise<Folder | null> {
    const row = await this.#db.get<FolderRow>('SELECT * FROM folders WHERE id = ?', [id])
    return row ? toFolder(row) : null
  }

  async create(input: {
    workspaceId: string
    name: string
    parentId?: string | null
  }): Promise<Folder> {
    const name = requireName(input.name)
    return this.#db.transaction(async (tx) => {
      await requireWorkspace(tx, input.workspaceId)
      const parentId = input.parentId ?? null
      await requireFolderIn(tx, input.workspaceId, parentId)
      const now = this.#ctx.now()
      const folder: Folder = {
        id: this.#ctx.newId(),
        workspaceId: input.workspaceId,
        parentId,
        name,
        createdAt: now,
        updatedAt: now,
      }
      await tx.run(
        'INSERT INTO folders (id, workspace_id, parent_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [folder.id, folder.workspaceId, parentId, name, now, now],
      )
      return folder
    })
  }

  async update(id: string, patch: { name?: string; parentId?: string | null }): Promise<Folder> {
    return this.#db.transaction(async (tx) => {
      const folder = await requireFolder(tx, id)
      const name = patch.name === undefined ? folder.name : requireName(patch.name)
      let parentId = folder.parentId
      if (patch.parentId !== undefined && patch.parentId !== folder.parentId) {
        parentId = patch.parentId
        await requireFolderIn(tx, folder.workspaceId, parentId)
        if (parentId !== null && (await isInSubtree(tx, id, parentId))) {
          throw invalid('A folder cannot move into itself or its subfolders')
        }
      }
      await tx.run('UPDATE folders SET name = ?, parent_id = ?, updated_at = ? WHERE id = ?', [
        name,
        parentId,
        this.#ctx.now(),
        id,
      ])
      return requireFolder(tx, id)
    })
  }

  async delete(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx.run('DELETE FROM folders WHERE id = ?', [id])
      await collectUnusedBlobs(tx)
    })
  }
}

async function isInSubtree(db: SqlExecutor, rootId: string, folderId: string): Promise<boolean> {
  const row = await db.get(
    `WITH RECURSIVE ancestors(id) AS (
       SELECT ?
       UNION
       SELECT folders.parent_id FROM folders JOIN ancestors ON folders.id = ancestors.id
       WHERE folders.parent_id IS NOT NULL
     )
     SELECT 1 AS found FROM ancestors WHERE id = ? LIMIT 1`,
    [folderId, rootId],
  )
  return row !== undefined
}
