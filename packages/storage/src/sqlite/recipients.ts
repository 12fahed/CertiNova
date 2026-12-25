import type { RecipientsRepository } from '../data-source.ts'
import { invalid, notFound } from '../errors.ts'
import type { SqlExecutor, SqlParams } from '../sql/driver.ts'
import type { Page, RecipientList, RecipientRow, RecipientValues } from '../types.ts'
import {
  chunks,
  fromJson,
  pageClause,
  placeholders,
  requireName,
  requireStringMap,
  toJson,
  type Context,
} from './context.ts'
import { requireProject, touchProject } from './projects.ts'

export const MAX_RECIPIENT_COLUMNS = 200

interface ListRow {
  id: string
  project_id: string
  name: string
  columns: string
  row_count: number
  created_at: number
  updated_at: number
  purged_at: number | null
}

interface RowRow {
  id: string
  list_id: string
  position: number
  values: string
}

const LIST_COLUMNS = `*, (SELECT count(*) FROM recipient_rows WHERE list_id = recipient_lists.id) AS row_count`

function toList(row: ListRow): RecipientList {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    columns: fromJson<string[]>(row.columns),
    rowCount: row.row_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    purgedAt: row.purged_at,
  }
}

function toRow(row: RowRow): RecipientRow {
  return {
    id: row.id,
    listId: row.list_id,
    position: row.position,
    values: fromJson<RecipientValues>(row.values),
  }
}

export function requireColumns(value: unknown): string[] {
  if (!Array.isArray(value)) throw invalid('Columns must be a list')
  if (value.length > MAX_RECIPIENT_COLUMNS) throw invalid('Too many columns')
  const columns = value.map((column) => requireName(column, 'Column name'))
  if (new Set(columns).size !== columns.length) throw invalid('Column names must be unique')
  return columns
}

export async function requireList(db: SqlExecutor, id: string): Promise<RecipientList> {
  const row = await db.get<ListRow>(`SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE id = ?`, [
    id,
  ])
  if (!row) throw notFound('Recipient list', id)
  return toList(row)
}

export class SqliteRecipients implements RecipientsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async lists(projectId: string): Promise<RecipientList[]> {
    const rows = await this.#db.all<ListRow>(
      `SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE project_id = ? ORDER BY created_at, id`,
      [projectId],
    )
    return rows.map(toList)
  }

  async getList(id: string): Promise<RecipientList | null> {
    const row = await this.#db.get<ListRow>(
      `SELECT ${LIST_COLUMNS} FROM recipient_lists WHERE id = ?`,
      [id],
    )
    return row ? toList(row) : null
  }

  async createList(input: {
    projectId: string
    name: string
    columns: string[]
    rows?: RecipientValues[]
  }): Promise<RecipientList> {
    const name = requireName(input.name)
    const columns = requireColumns(input.columns)
    const rows = this.#rowParams(input.rows ?? [])
    return this.#db.transaction(async (tx) => {
      await requireProject(tx, input.projectId)
      const now = this.#ctx.now()
      const id = this.#ctx.newId()
      await tx.run(
        'INSERT INTO recipient_lists (id, project_id, name, columns, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, input.projectId, name, JSON.stringify(columns), now, now],
      )
      await this.#insertRows(tx, id, rows, 0)
      await touchProject(tx, input.projectId, now)
      return requireList(tx, id)
    })
  }

  async updateList(
    id: string,
    patch: { name?: string; columns?: string[] },
  ): Promise<RecipientList> {
    const name = patch.name === undefined ? null : requireName(patch.name)
    const columns =
      patch.columns === undefined ? null : JSON.stringify(requireColumns(patch.columns))
    return this.#db.transaction(async (tx) => {
      await requireList(tx, id)
      await tx.run(
        'UPDATE recipient_lists SET name = coalesce(?, name), columns = coalesce(?, columns), updated_at = ? WHERE id = ?',
        [name, columns, this.#ctx.now(), id],
      )
      return requireList(tx, id)
    })
  }

  async deleteList(id: string): Promise<void> {
    await this.#db.run('DELETE FROM recipient_lists WHERE id = ?', [id])
  }

  async rows(listId: string, page?: Page): Promise<RecipientRow[]> {
    const { sql, params } = pageClause(page)
    const rows = await this.#db.all<RowRow>(
      `SELECT * FROM recipient_rows WHERE list_id = ? ORDER BY position, id ${sql}`,
      [listId, ...params],
    )
    return rows.map(toRow)
  }

  async replaceRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const values = this.#rowParams(rows)
    return this.#db.transaction(async (tx) => {
      await requireList(tx, listId)
      await tx.run('DELETE FROM recipient_rows WHERE list_id = ?', [listId])
      await this.#insertRows(tx, listId, values, 0)
      await this.#touch(tx, listId)
      return requireList(tx, listId)
    })
  }

  async appendRows(listId: string, rows: RecipientValues[]): Promise<RecipientList> {
    const values = this.#rowParams(rows)
    return this.#db.transaction(async (tx) => {
      await requireList(tx, listId)
      const next = await tx.get<{ next: number }>(
        'SELECT coalesce(max(position), -1) + 1 AS next FROM recipient_rows WHERE list_id = ?',
        [listId],
      )
      await this.#insertRows(tx, listId, values, next?.next ?? 0)
      await this.#touch(tx, listId)
      return requireList(tx, listId)
    })
  }

  async updateRow(rowId: string, values: RecipientValues): Promise<RecipientRow> {
    const json = toJson(requireStringMap(values))
    return this.#db.transaction(async (tx) => {
      const row = await tx.get<RowRow>('SELECT * FROM recipient_rows WHERE id = ?', [rowId])
      if (!row) throw notFound('Recipient row', rowId)
      await tx.run('UPDATE recipient_rows SET "values" = ? WHERE id = ?', [json, rowId])
      await this.#touch(tx, row.list_id)
      return { ...toRow(row), values: fromJson<RecipientValues>(json) }
    })
  }

  async deleteRows(rowIds: string[]): Promise<void> {
    await this.#db.transaction(async (tx) => {
      const listIds = new Set<string>()
      for (const ids of chunks(rowIds)) {
        const rows = await tx.all<{ list_id: string }>(
          `SELECT DISTINCT list_id FROM recipient_rows WHERE id IN (${placeholders(ids.length)})`,
          ids,
        )
        for (const row of rows) listIds.add(row.list_id)
        await tx.run(`DELETE FROM recipient_rows WHERE id IN (${placeholders(ids.length)})`, ids)
      }
      for (const listId of listIds) await this.#touch(tx, listId)
    })
  }

  #rowParams(rows: readonly RecipientValues[]): string[] {
    if (!Array.isArray(rows)) throw invalid('Rows must be a list')
    return rows.map((row) => toJson(requireStringMap(row, 'Row values')))
  }

  async #insertRows(tx: SqlExecutor, listId: string, rows: string[], start: number): Promise<void> {
    const params: SqlParams[] = rows.map((values, index) => [
      this.#ctx.newId(),
      listId,
      start + index,
      values,
    ])
    await tx.runMany(
      'INSERT INTO recipient_rows (id, list_id, position, "values") VALUES (?, ?, ?, ?)',
      params,
    )
  }

  async #touch(tx: SqlExecutor, listId: string): Promise<void> {
    await tx.run('UPDATE recipient_lists SET updated_at = ?, purged_at = NULL WHERE id = ?', [
      this.#ctx.now(),
      listId,
    ])
  }
}
