import type { ProjectsRepository } from '../data-source.ts'
import { notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Project } from '../types.ts'
import { requireName, type Context } from './context.ts'
import { requireFolderIn } from './folders.ts'
import { collectUnusedBlobs, requireWorkspace } from './workspaces.ts'

interface ProjectRow {
  id: string
  workspace_id: string
  folder_id: string | null
  name: string
  created_at: number
  updated_at: number
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    folderId: row.folder_id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function requireProject(db: SqlExecutor, id: string): Promise<Project> {
  const row = await db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', [id])
  if (!row) throw notFound('Project', id)
  return toProject(row)
}

export async function touchProject(db: SqlExecutor, id: string, now: number): Promise<void> {
  await db.run('UPDATE projects SET updated_at = ? WHERE id = ?', [now, id])
}

export class SqliteProjects implements ProjectsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(workspaceId: string, filter: { folderId?: string | null } = {}): Promise<Project[]> {
    let sql = 'SELECT * FROM projects WHERE workspace_id = ?'
    const params: (string | null)[] = [workspaceId]
    if (filter.folderId === null) sql += ' AND folder_id IS NULL'
    else if (filter.folderId !== undefined) {
      sql += ' AND folder_id = ?'
      params.push(filter.folderId)
    }
    const rows = await this.#db.all<ProjectRow>(`${sql} ORDER BY updated_at DESC, id DESC`, params)
    return rows.map(toProject)
  }

  async get(id: string): Promise<Project | null> {
    const row = await this.#db.get<ProjectRow>('SELECT * FROM projects WHERE id = ?', [id])
    return row ? toProject(row) : null
  }

  async create(input: {
    workspaceId: string
    name: string
    folderId?: string | null
  }): Promise<Project> {
    const name = requireName(input.name)
    return this.#db.transaction(async (tx) => {
      await requireWorkspace(tx, input.workspaceId)
      const folderId = input.folderId ?? null
      await requireFolderIn(tx, input.workspaceId, folderId)
      const now = this.#ctx.now()
      const project: Project = {
        id: this.#ctx.newId(),
        workspaceId: input.workspaceId,
        folderId,
        name,
        createdAt: now,
        updatedAt: now,
      }
      await tx.run(
        'INSERT INTO projects (id, workspace_id, folder_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [project.id, project.workspaceId, folderId, name, now, now],
      )
      return project
    })
  }

  async update(id: string, patch: { name?: string; folderId?: string | null }): Promise<Project> {
    return this.#db.transaction(async (tx) => {
      const project = await requireProject(tx, id)
      const name = patch.name === undefined ? project.name : requireName(patch.name)
      const folderId = patch.folderId === undefined ? project.folderId : patch.folderId
      await requireFolderIn(tx, project.workspaceId, folderId)
      await tx.run('UPDATE projects SET name = ?, folder_id = ?, updated_at = ? WHERE id = ?', [
        name,
        folderId,
        this.#ctx.now(),
        id,
      ])
      return requireProject(tx, id)
    })
  }

  async delete(id: string): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await tx.run('DELETE FROM projects WHERE id = ?', [id])
      await collectUnusedBlobs(tx)
    })
  }
}
