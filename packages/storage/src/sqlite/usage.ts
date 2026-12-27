import type { UsageRepository } from '../data-source.ts'
import { invalid } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { UsageInstall } from '../types.ts'
import type { Context } from './context.ts'

interface UsageRow {
  install_id: string
  created_at: number
  notice_shown_at: number | null
  notice_dismissed_at: number | null
  opened_day: string | null
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

function toInstall(row: UsageRow): UsageInstall {
  return {
    installId: row.install_id,
    createdAt: row.created_at,
    noticeShownAt: row.notice_shown_at,
    noticeDismissedAt: row.notice_dismissed_at,
    openedDay: row.opened_day,
  }
}

export class SqliteUsage implements UsageRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async install(): Promise<UsageInstall> {
    // A random v4 UUID: unlike the v7 IDs elsewhere it holds no creation time.
    await this.#db.run(
      'INSERT OR IGNORE INTO usage_install (id, install_id, created_at) VALUES (1, ?, ?)',
      [crypto.randomUUID(), this.#ctx.now()],
    )
    const row = await this.#db.get<UsageRow>('SELECT * FROM usage_install WHERE id = 1')
    return toInstall(row!)
  }

  async noticeShown(): Promise<UsageInstall> {
    await this.install()
    await this.#db.run(
      'UPDATE usage_install SET notice_shown_at = coalesce(notice_shown_at, ?) WHERE id = 1',
      [this.#ctx.now()],
    )
    return this.install()
  }

  async dismissNotice(): Promise<UsageInstall> {
    await this.noticeShown()
    await this.#db.run(
      'UPDATE usage_install SET notice_dismissed_at = coalesce(notice_dismissed_at, ?) WHERE id = 1',
      [this.#ctx.now()],
    )
    return this.install()
  }

  async claimAppOpened(day: string): Promise<boolean> {
    if (typeof day !== 'string' || !DAY.test(day)) throw invalid('Invalid day')
    await this.install()
    const { changes } = await this.#db.run(
      'UPDATE usage_install SET opened_day = ? WHERE id = 1 AND opened_day IS NOT ?',
      [day, day],
    )
    return changes === 1
  }
}
