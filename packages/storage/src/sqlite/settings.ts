import type { SettingsRepository } from '../data-source.ts'
import { invalid } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { JsonValue, Setting } from '../types.ts'
import { fromJson, toJson, type Context } from './context.ts'

interface SettingRow {
  workspace_id: string | null
  key: string
  value: string
  updated_at: number
}

function toSetting(row: SettingRow): Setting {
  return {
    workspaceId: row.workspace_id,
    key: row.key,
    value: fromJson(row.value),
    updatedAt: row.updated_at,
  }
}

function requireKey(key: unknown): string {
  if (typeof key !== 'string' || !/^[\w.-]{1,100}$/.test(key)) throw invalid('Invalid setting key')
  return key
}

export async function readSetting(
  db: SqlExecutor,
  key: string,
  workspaceId: string | null,
): Promise<JsonValue | null> {
  const row = await db.get<SettingRow>(
    'SELECT * FROM settings WHERE key = ? AND workspace_id IS ?',
    [key, workspaceId],
  )
  return row ? fromJson(row.value) : null
}

export class SqliteSettings implements SettingsRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async get(key: string, workspaceId: string | null = null): Promise<JsonValue | null> {
    return readSetting(this.#db, requireKey(key), workspaceId)
  }

  async set(key: string, value: JsonValue, workspaceId: string | null = null): Promise<Setting> {
    const row: SettingRow = {
      workspace_id: workspaceId,
      key: requireKey(key),
      value: toJson(value, 'Setting value'),
      updated_at: this.#ctx.now(),
    }
    await this.#db.run(
      `INSERT INTO settings (workspace_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (coalesce(workspace_id, ''), key)
       DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [row.workspace_id, row.key, row.value, row.updated_at],
    )
    return toSetting(row)
  }

  async delete(key: string, workspaceId: string | null = null): Promise<void> {
    await this.#db.run('DELETE FROM settings WHERE key = ? AND workspace_id IS ?', [
      requireKey(key),
      workspaceId,
    ])
  }

  async list(workspaceId: string | null = null): Promise<Setting[]> {
    const rows = await this.#db.all<SettingRow>(
      'SELECT * FROM settings WHERE workspace_id IS ? ORDER BY key',
      [workspaceId],
    )
    return rows.map(toSetting)
  }
}
