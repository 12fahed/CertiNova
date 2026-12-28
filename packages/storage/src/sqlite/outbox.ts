import type { OutboxRepository } from '../data-source.ts'
import { invalid } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import type { JsonValue, OutboxEvent } from '../types.ts'
import { chunks, fromJson, placeholders, toJson, type Context } from './context.ts'

interface OutboxRow {
  id: string
  kind: string
  payload: string
  created_at: number
  attempts: number
  next_attempt_at: number
}

function toEvent(row: OutboxRow): OutboxEvent {
  return {
    id: row.id,
    kind: row.kind,
    payload: fromJson(row.payload),
    createdAt: row.created_at,
    attempts: row.attempts,
    nextAttemptAt: row.next_attempt_at,
  }
}

export class SqliteOutbox implements OutboxRepository {
  readonly #db: SqlExecutor
  readonly #ctx: Context

  constructor(db: SqlExecutor, ctx: Context) {
    this.#db = db
    this.#ctx = ctx
  }

  async enqueue(kind: string, payload: JsonValue): Promise<OutboxEvent> {
    if (typeof kind !== 'string' || !/^[a-z_]{1,50}$/.test(kind))
      throw invalid('Invalid event kind')
    const now = this.#ctx.now()
    const event: OutboxEvent = {
      id: this.#ctx.newId(),
      kind,
      payload: fromJson(toJson(payload, 'Event payload')),
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
    }
    await this.#db.run(
      'INSERT INTO outbox (id, kind, payload, created_at, attempts, next_attempt_at) VALUES (?, ?, ?, ?, 0, ?)',
      [event.id, kind, JSON.stringify(event.payload), now, now],
    )
    return event
  }

  async due(input: { now?: number; limit?: number } = {}): Promise<OutboxEvent[]> {
    const rows = await this.#db.all<OutboxRow>(
      'SELECT * FROM outbox WHERE next_attempt_at <= ? ORDER BY created_at, id LIMIT ?',
      [input.now ?? this.#ctx.now(), input.limit ?? 100],
    )
    return rows.map(toEvent)
  }

  async retryLater(id: string, nextAttemptAt: number): Promise<void> {
    await this.#db.run(
      'UPDATE outbox SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ?',
      [nextAttemptAt, id],
    )
  }

  async remove(ids: string[]): Promise<void> {
    await this.#db.transaction(async (tx: SqlExecutor) => {
      for (const part of chunks(ids)) {
        await tx.run(`DELETE FROM outbox WHERE id IN (${placeholders(part.length)})`, part)
      }
    })
  }

  async count(): Promise<number> {
    const row = await this.#db.get<{ count: number }>('SELECT count(*) AS count FROM outbox')
    return row?.count ?? 0
  }

  async prune(input: { before: number; keep: number }): Promise<number> {
    const keep = Math.max(0, Math.floor(input.keep))
    return this.#db.transaction(async (tx: SqlExecutor) => {
      const old = await tx.run('DELETE FROM outbox WHERE created_at < ?', [input.before])
      const over = await tx.run(
        `DELETE FROM outbox WHERE id IN (
           SELECT id FROM outbox ORDER BY created_at DESC, id DESC LIMIT -1 OFFSET ?)`,
        [keep],
      )
      return old.changes + over.changes
    })
  }
}
