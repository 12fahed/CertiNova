import { computed, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { StorageError } from '@certinova/storage'
import type { LockKeeperOptions } from '@certinova/storage/supabase'
import type { DesignLockKeeper } from '@/lib/accounts/accounts.ts'
import { hasCode } from '@/lib/errors.ts'

/**
 * - `off`: a personal design, no lock.
 * - `viewer` / `offline`: read-only for this person or this moment.
 * - `held`: this person edits. `other`: a teammate does (`holder`).
 * - `lost`: this person was editing and someone took over; the unsaved edit stays on screen.
 */
export type LockStatus = 'off' | 'viewer' | 'offline' | 'acquiring' | 'held' | 'other' | 'lost'

export interface DesignLockDeps {
  /** Drops anyone's lock on this design (owners and admins). */
  breakLock(): Promise<unknown>
  keep(options: LockKeeperOptions): DesignLockKeeper
  /** The role allows editing (editor or above). */
  mayEdit(): boolean
  online(): boolean
  /** Owners and admins may take over. */
  mayBreak(): boolean
  /** Loads the stored document, after a teammate's edits. */
  reload(): Promise<void>
  /** How often to look again while a teammate holds the lock. */
  retryMs?: number
}

export interface DesignLock {
  readonly status: Ref<LockStatus>
  /** User ID of whoever holds it while `other` or `lost`. */
  readonly holder: Ref<string | null>
  readonly busy: Ref<boolean>
  readonly problem: ShallowRef<unknown>
  readonly canEdit: ComputedRef<boolean>
  readonly canTakeOver: ComputedRef<boolean>
  start(): Promise<void>
  /** Try to take a free lock now (after a lock change, or on a timer). */
  retry(): Promise<void>
  /** Owners and admins: break the teammate's lock, then take it. */
  takeOver(): Promise<void>
  /** Autosave was refused (`locked` or `design-lock-lost`). */
  lose(error: StorageError | unknown): void
  /** After `lost`: drop the unsaved edit, load the latest, and edit again if the lock is free. */
  regain(): Promise<void>
  /** Release (best effort) and stop timers. */
  stop(): Promise<void>
}

const holderOf = (error: unknown) => (error as { detail?: unknown } | null)?.detail

/** The studio's soft lock on one team design (P7.5). */
export function createDesignLock(deps: DesignLockDeps): DesignLock {
  const status = ref<LockStatus>('acquiring')
  const holder = ref<string | null>(null)
  const busy = ref(false)
  const problem = shallowRef<unknown>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  const keeper = deps.keep({
    onLost: (error) => lose(error),
    onError: (error) => (problem.value = error),
  })

  function schedule(): void {
    clearTimeout(timer)
    if (stopped) return
    timer = setTimeout(() => void retry(), deps.retryMs ?? 15_000)
  }

  /** Takes the lock; `fresh` reloads the document first when someone else may have changed it. */
  async function acquire(fresh: boolean): Promise<void> {
    if (stopped) return
    if (!deps.mayEdit()) {
      status.value = 'viewer'
      return
    }
    if (!deps.online()) {
      status.value = 'offline'
      schedule()
      return
    }
    try {
      await keeper.start()
      if (stopped) {
        await keeper.stop()
        return
      }
      if (fresh) await deps.reload()
      holder.value = null
      problem.value = null
      status.value = 'held'
    } catch (error) {
      if (hasCode(error, 'locked')) {
        const id = holderOf(error)
        holder.value = typeof id === 'string' ? id : null
        status.value = 'other'
      } else {
        problem.value = error
        status.value = hasCode(error, 'offline') ? 'offline' : 'other'
      }
      schedule()
    }
  }

  async function retry(): Promise<void> {
    if (status.value === 'held' || status.value === 'lost' || busy.value) return
    await acquire(true)
  }

  function lose(error: unknown): void {
    if (status.value !== 'held') return
    clearTimeout(timer)
    const id = holderOf(error)
    holder.value = typeof id === 'string' ? id : holder.value
    status.value = 'lost'
    void keeper.stop()
  }

  return {
    status,
    holder,
    busy,
    problem,
    canEdit: computed(() => status.value === 'held'),
    canTakeOver: computed(
      () => status.value === 'other' && holder.value !== null && deps.mayBreak(),
    ),
    start: () => acquire(false),
    retry,
    async takeOver() {
      if (busy.value) return
      busy.value = true
      try {
        await deps.breakLock()
        await acquire(true)
      } catch (error) {
        problem.value = error
      } finally {
        busy.value = false
      }
    },
    lose,
    async regain() {
      if (busy.value) return
      busy.value = true
      try {
        await deps.reload()
        status.value = 'acquiring'
        await acquire(false)
      } finally {
        busy.value = false
      }
    },
    async stop() {
      stopped = true
      clearTimeout(timer)
      await keeper.stop()
    },
  }
}
