import { invalid } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { Context } from '../sqlite/context.ts'
import { deleteBatchPhotos } from '../sqlite/batches.ts'
import { deleteListPhotos } from '../sqlite/recipients.ts'
import { readSetting } from '../sqlite/settings.ts'
import { requireWorkspace } from '../sqlite/workspaces.ts'

/** Per-workspace setting: whole days, or absent for off. */
export const RETENTION_SETTING = 'recipients.retentionDays'
export const MAX_RETENTION_DAYS = 3650
const DAY_MS = 24 * 60 * 60 * 1000

export interface PurgeResult {
  batches: number
  batchRows: number
  recipientLists: number
  recipientRows: number
  recipientPhotos: number
}

export interface RetentionService {
  /** `null` means off. */
  getDays(workspaceId: string): Promise<number | null>
  setDays(workspaceId: string, days: number | null): Promise<void>
  /** Applies the rule in every workspace that has it on. Runs on open as well. */
  purge(now?: number): Promise<PurgeResult>
}

export function createRetentionService(db: SqlExecutor, ctx: Context): RetentionService {
  return {
    async getDays(workspaceId) {
      const value = await readSetting(db, RETENTION_SETTING, workspaceId)
      return isDays(value) ? value : null
    },

    async setDays(workspaceId, days) {
      if (days !== null && !isDays(days)) {
        throw invalid(`Days must be a whole number from 1 to ${MAX_RETENTION_DAYS}`)
      }
      await db.transaction(async (tx) => {
        await requireWorkspace(tx, workspaceId)
        if (days === null) {
          await tx.run('DELETE FROM settings WHERE workspace_id = ? AND key = ?', [
            workspaceId,
            RETENTION_SETTING,
          ])
          return
        }
        await tx.run(
          `INSERT INTO settings (workspace_id, key, value, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (coalesce(workspace_id, ''), key)
           DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          [workspaceId, RETENTION_SETTING, JSON.stringify(days), ctx.now()],
        )
      })
    },

    purge(now = ctx.now()) {
      return db.transaction(async (tx) => {
        const result: PurgeResult = {
          batches: 0,
          batchRows: 0,
          recipientLists: 0,
          recipientRows: 0,
          recipientPhotos: 0,
        }
        const rules = await tx.all<{ workspace_id: string; value: string }>(
          'SELECT workspace_id, value FROM settings WHERE key = ? AND workspace_id IS NOT NULL',
          [RETENTION_SETTING],
        )
        for (const rule of rules) {
          const days: unknown = JSON.parse(rule.value)
          if (!isDays(days)) continue
          const cutoff = now - days * DAY_MS
          const batches = await tx.all<{ id: string }>(
            `SELECT batches.id FROM batches JOIN projects ON projects.id = batches.project_id
             WHERE projects.workspace_id = ? AND batches.created_at < ? AND batches.purged_at IS NULL`,
            [rule.workspace_id, cutoff],
          )
          for (const { id } of batches) {
            result.batchRows += (
              await tx.run('DELETE FROM batch_rows WHERE batch_id = ?', [id])
            ).changes
            await deleteBatchPhotos(tx, id)
            await tx.run('UPDATE batches SET purged_at = ? WHERE id = ?', [now, id])
            result.batches++
          }
          const lists = await tx.all<{ id: string }>(
            `SELECT recipient_lists.id FROM recipient_lists
             JOIN projects ON projects.id = recipient_lists.project_id
             WHERE projects.workspace_id = ? AND recipient_lists.updated_at < ?
               AND recipient_lists.purged_at IS NULL`,
            [rule.workspace_id, cutoff],
          )
          for (const { id } of lists) {
            result.recipientRows += (
              await tx.run('DELETE FROM recipient_rows WHERE list_id = ?', [id])
            ).changes
            result.recipientPhotos += await deleteListPhotos(tx, id)
            await tx.run('UPDATE recipient_lists SET purged_at = ? WHERE id = ?', [now, id])
            result.recipientLists++
          }
        }
        return result
      })
    },
  }
}

function isDays(value: unknown): value is number {
  return (
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_RETENTION_DAYS
  )
}
