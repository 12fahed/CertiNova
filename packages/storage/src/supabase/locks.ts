import { StorageError } from '../errors.ts'
import type { Timestamp } from '../types.ts'
import type { TeamClient } from './client.ts'
import type { Tables } from './database.types.ts'
import { toStorageError, unwrap, unwrapNullable } from './errors.ts'
import { time } from './mappers.ts'

/** How long a lock lives after the last renew (set by the database). */
export const LOCK_TTL_MS = 90_000
/** How often `LockKeeper` renews. */
export const LOCK_RENEW_MS = 30_000

export interface DesignLock {
  designId: string
  teamId: string
  /** User ID of the member editing the design. */
  holder: string
  acquiredAt: Timestamp
  expiresAt: Timestamp
}

export interface DesignLocksService {
  /** The live lock on a design, or null. */
  get(designId: string): Promise<DesignLock | null>
  /** Takes or refreshes the lock. Fails with `locked` (detail: the holder) while someone holds it. */
  acquire(designId: string): Promise<DesignLock>
  /** Heartbeat. Fails with `design-lock-lost` (detail: the new holder) if someone took it. */
  renew(designId: string): Promise<DesignLock>
  /** Drops the caller's lock. False when the caller did not hold it. */
  release(designId: string): Promise<boolean>
  /** Owners and admins drop anyone's lock. False when there was none. */
  break(designId: string): Promise<boolean>
}

function toLock(row: Tables<'design_locks'>): DesignLock {
  return {
    designId: row.design_id,
    teamId: row.team_id,
    holder: row.holder,
    acquiredAt: time(row.acquired_at),
    expiresAt: time(row.expires_at),
  }
}

export class SupabaseDesignLocks implements DesignLocksService {
  readonly #client: TeamClient

  constructor(client: TeamClient) {
    this.#client = client
  }

  async get(designId: string): Promise<DesignLock | null> {
    const row = unwrapNullable(
      await this.#client
        .from('design_locks')
        .select()
        .eq('design_id', designId)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle(),
    )
    return row ? toLock(row) : null
  }

  async acquire(designId: string): Promise<DesignLock> {
    return toLock(
      unwrap(await this.#client.rpc('acquire_design_lock', { design_id: designId }), 'Design'),
    )
  }

  async renew(designId: string): Promise<DesignLock> {
    return toLock(
      unwrap(await this.#client.rpc('renew_design_lock', { design_id: designId }), 'Design'),
    )
  }

  async release(designId: string): Promise<boolean> {
    return unwrap(await this.#client.rpc('release_design_lock', { design_id: designId })) === true
  }

  async break(designId: string): Promise<boolean> {
    return unwrap(await this.#client.rpc('break_design_lock', { design_id: designId })) === true
  }
}

export interface LockKeeperOptions {
  intervalMs?: number
  ttlMs?: number
  /** The lock is gone: someone took it, or no renew succeeded for a whole TTL. Editing must stop. */
  onLost?: (error: StorageError) => void
  /** A renew failed (offline, for example). The keeper keeps trying until the TTL runs out. */
  onError?: (error: StorageError) => void
  now?: () => number
}

/** Holds a design lock while the studio edits: renews it on an interval and reports a loss. */
export class LockKeeper {
  readonly #locks: Pick<DesignLocksService, 'acquire' | 'renew' | 'release'>
  readonly #designId: string
  readonly #interval: number
  readonly #ttl: number
  readonly #options: LockKeeperOptions
  readonly #now: () => number
  #timer: ReturnType<typeof setInterval> | null = null
  #lock: DesignLock | null = null
  #renewedAt = 0
  #renewing = false

  constructor(
    locks: Pick<DesignLocksService, 'acquire' | 'renew' | 'release'>,
    designId: string,
    options: LockKeeperOptions = {},
  ) {
    this.#locks = locks
    this.#designId = designId
    this.#interval = options.intervalMs ?? LOCK_RENEW_MS
    this.#ttl = options.ttlMs ?? LOCK_TTL_MS
    this.#options = options
    this.#now = options.now ?? Date.now
  }

  get held(): boolean {
    return this.#lock !== null
  }

  get lock(): DesignLock | null {
    return this.#lock
  }

  /** Takes the lock and starts renewing. Fails with `locked` while another member holds it. */
  async start(): Promise<DesignLock> {
    const lock = await this.#locks.acquire(this.#designId)
    this.#lock = lock
    this.#renewedAt = this.#now()
    this.#stopTimer()
    this.#timer = setInterval(() => void this.#tick(), this.#interval)
    return lock
  }

  /** Stops renewing and releases the lock (best effort). */
  async stop(): Promise<void> {
    this.#stopTimer()
    if (!this.#lock) return
    this.#lock = null
    await this.#locks.release(this.#designId).catch(() => false)
  }

  async #tick(): Promise<void> {
    if (this.#renewing || !this.#lock) return
    this.#renewing = true
    try {
      this.#lock = await this.#locks.renew(this.#designId)
      this.#renewedAt = this.#now()
    } catch (cause) {
      const error = toStorageError(cause)
      if (!this.#lock) return
      if (error.code === 'design-lock-lost' || error.code === 'not-found') this.#lose(error)
      else if (this.#now() - this.#renewedAt >= this.#ttl) {
        this.#lose(
          new StorageError('design-lock-lost', 'The design lock expired', {
            reason: 'lock_lost',
            cause: error,
          }),
        )
      } else this.#options.onError?.(error)
    } finally {
      this.#renewing = false
    }
  }

  #lose(error: StorageError): void {
    this.#stopTimer()
    this.#lock = null
    this.#options.onLost?.(error)
  }

  #stopTimer(): void {
    if (this.#timer !== null) clearInterval(this.#timer)
    this.#timer = null
  }
}
