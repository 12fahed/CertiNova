import type { DesignsRepository } from '../data-source.ts'
import { notFound } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Design, DesignDocument } from '../types.ts'
import { fromJson, requireName, toJson, type Context } from './context.ts'
import { requireProject, touchProject } from './projects.ts'

interface DesignRow {
  id: string
  project_id: string
  name: string
  document: string
  created_at: number
  updated_at: number
}

function toDesign(row: DesignRow): Design {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    document: fromJson<DesignDocument>(row.document),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function requireDesign(db: SqlExecutor, id: string): Promise<Design> {
  const row = await db.get<DesignRow>('SELECT * FROM designs WHERE id = ?', [id])
  if (!row) throw notFound('Design', id)
  return toDesign(row)
}

export class SqliteDesigns implements DesignsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async list(projectId: string): Promise<Design[]> {
    const rows = await this.#db.all<DesignRow>(
      'SELECT * FROM designs WHERE project_id = ? ORDER BY created_at, id',
      [projectId],
    )
    return rows.map(toDesign)
  }

  async get(id: string): Promise<Design | null> {
    const row = await this.#db.get<DesignRow>('SELECT * FROM designs WHERE id = ?', [id])
    return row ? toDesign(row) : null
  }

  async create(input: {
    projectId: string
    name: string
    document: DesignDocument
  }): Promise<Design> {
    const name = requireName(input.name)
    const document = toJson(input.document, 'Design document')
    return this.#db.transaction(async (tx) => {
      await requireProject(tx, input.projectId)
      const now = this.#ctx.now()
      const id = this.#ctx.newId()
      await tx.run(
        'INSERT INTO designs (id, project_id, name, document, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, input.projectId, name, document, now, now],
      )
      await touchProject(tx, input.projectId, now)
      return requireDesign(tx, id)
    })
  }

  async update(id: string, patch: { name?: string; document?: DesignDocument }): Promise<Design> {
    const name = patch.name === undefined ? null : requireName(patch.name)
    const document = patch.document === undefined ? null : toJson(patch.document, 'Design document')
    return this.#db.transaction(async (tx) => {
      const design = await requireDesign(tx, id)
      const now = this.#ctx.now()
      await tx.run(
        'UPDATE designs SET name = coalesce(?, name), document = coalesce(?, document), updated_at = ? WHERE id = ?',
        [name, document, now, id],
      )
      await touchProject(tx, design.projectId, now)
      return requireDesign(tx, id)
    })
  }

  async delete(id: string): Promise<void> {
    await this.#db.run('DELETE FROM designs WHERE id = ?', [id])
  }
}
