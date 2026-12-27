import { USAGE_LIMITS } from '@certinova/directory-client'
import type { OutboxRepository } from '@certinova/storage'
import { wireEvent } from './events.ts'
import type { UsageTransport } from './transport.ts'

export type UsageOutbox = Pick<OutboxRepository, 'due' | 'remove' | 'prune'>

export type FlushTrigger =
  'start' | 'online' | 'hidden' | 'interval' | 'queued' | 'retry' | 'notice'

export interface Timers {
  set(callback: () => void, ms: number): unknown
  clear(handle: unknown): void
}

export interface SenderOptions {
  /** The open device outbox, or null while none is open. */
  readonly outbox: () => UsageOutbox | null
  /** Null when no directory is configured: events queue but are never sent. */
  readonly transport: UsageTransport | null
  /** False until the usage notice has been on screen once. */
  readonly maySend: () => boolean
  readonly now: () => number
  /** 0 ≤ x < 1, for jitter. */
  readonly random: () => number
  readonly timers: Timers
}

export const SENDER = {
  batchSize: USAGE_LIMITS.eventsPerRequest,
  /** Batches per flush, so a long backlog goes out over a few flushes. */
  batchesPerFlush: 10,
  backoffBaseMs: 30_000,
  backoffMaxMs: 60 * 60_000,
} as const

/** Removes events the Worker will refuse anyway: too old, or past the outbox size. */
export function pruneOutbox(outbox: UsageOutbox, now: number): Promise<number> {
  return outbox.prune({ before: now - USAGE_LIMITS.maxAgeMs, keep: USAGE_LIMITS.outboxSize })
}

/** Exponential with jitter: 50–100 % of base·2^(failures−1), capped. */
export function backoffMs(failures: number, random: number): number {
  const full = Math.min(SENDER.backoffMaxMs, SENDER.backoffBaseMs * 2 ** Math.max(0, failures - 1))
  return Math.round(full * (0.5 + random / 2))
}

/** Sends queued events in batches. Never throws; failures wait and retry. */
export class UsageSender {
  readonly #options: SenderOptions
  #running: Promise<void> | null = null
  #failures = 0
  /** No sends before this (backoff). `online` may skip it. */
  #retryAt = 0
  /** No sends before this, whatever the trigger: the Worker's Retry-After. */
  #holdUntil = 0
  #timer: unknown = null

  constructor(options: SenderOptions) {
    this.#options = options
  }

  flush(trigger: FlushTrigger): Promise<void> {
    if (this.#running) return this.#running
    this.#running = this.#run(trigger)
      .catch(() => undefined)
      .finally(() => {
        this.#running = null
      })
    return this.#running
  }

  /** Clears timers and backoff, e.g. when the database closes. */
  reset(): void {
    if (this.#timer !== null) this.#options.timers.clear(this.#timer)
    this.#timer = null
    this.#failures = 0
    this.#retryAt = 0
    this.#holdUntil = 0
  }

  async #run(trigger: FlushTrigger): Promise<void> {
    const { transport, now } = this.#options
    const outbox = this.#options.outbox()
    if (!outbox || !transport || !this.#options.maySend()) return
    const time = now()
    if (time < this.#holdUntil) return
    if (time < this.#retryAt && trigger !== 'online') return

    await pruneOutbox(outbox, time)
    for (let i = 0; i < SENDER.batchesPerFlush; i++) {
      const rows = await outbox.due({ now: now(), limit: SENDER.batchSize })
      if (rows.length === 0) break
      const events = []
      const malformed: string[] = []
      for (const row of rows) {
        const event = wireEvent(row)
        if (event) events.push(event)
        else malformed.push(row.id)
      }
      if (malformed.length > 0) await outbox.remove(malformed)
      if (events.length === 0) continue

      const outcome = await transport.send(events, { keepalive: trigger === 'hidden' })
      if (outcome.kind === 'retry') {
        this.#failed(outcome.retryAfterMs)
        return
      }
      this.#failures = 0
      this.#retryAt = 0
      // Accepted, duplicate and rejected events are all done with; so is a malformed batch.
      await outbox.remove(events.map((event) => event.id))
      if (rows.length < SENDER.batchSize) break
    }
  }

  #failed(retryAfterMs: number | null): void {
    const { now, random, timers } = this.#options
    this.#failures++
    const wait = Math.max(retryAfterMs ?? 0, backoffMs(this.#failures, random()))
    this.#retryAt = now() + wait
    if (retryAfterMs !== null) this.#holdUntil = now() + retryAfterMs
    if (this.#timer !== null) timers.clear(this.#timer)
    this.#timer = timers.set(() => {
      this.#timer = null
      void this.flush('retry')
    }, wait)
  }
}
