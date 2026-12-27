import { afterEach, describe, expect, it, vi } from 'vitest'
import { StorageError } from '@certinova/storage'
import type { LockKeeperOptions } from '@certinova/storage/supabase'
import { createDesignLock, type DesignLockDeps } from './design-lock.ts'

const BOB = 'bob-id'
const locked = () => new StorageError('locked', 'busy', { reason: 'design_locked', detail: BOB })

/** A keeper whose lock is held by Bob until `free()`. */
function setup(options: { role?: 'owner' | 'editor' | 'viewer'; heldByBob?: boolean } = {}) {
  let bobHolds = options.heldByBob ?? false
  let held = false
  let keeperOptions: LockKeeperOptions = {}
  const deps: DesignLockDeps = {
    keep(next) {
      keeperOptions = next
      return {
        get held() {
          return held
        },
        start: vi.fn(async () => {
          if (bobHolds) throw locked()
          held = true
        }),
        stop: vi.fn(async () => {
          held = false
        }),
      }
    },
    breakLock: vi.fn(async () => {
      bobHolds = false
    }),
    mayEdit: () => options.role !== 'viewer',
    online: () => true,
    mayBreak: () => options.role === 'owner',
    reload: vi.fn(async () => undefined),
    retryMs: 1000,
  }
  const lock = createDesignLock(deps)
  return {
    lock,
    deps,
    free: () => (bobHolds = false),
    takeByBob: () =>
      keeperOptions.onLost?.(new StorageError('design-lock-lost', 'x', { detail: BOB })),
  }
}

afterEach(() => vi.useRealTimers())

describe('createDesignLock', () => {
  it('holds a free lock and edits', async () => {
    const { lock } = setup()
    await lock.start()
    expect(lock.status.value).toBe('held')
    expect(lock.canEdit.value).toBe(true)
    await lock.stop()
  })

  it('opens read-only while a teammate holds it, and takes it once it frees', async () => {
    vi.useFakeTimers()
    const { lock, deps, free } = setup({ heldByBob: true })
    await lock.start()
    expect(lock.status.value).toBe('other')
    expect(lock.holder.value).toBe(BOB)
    expect(lock.canEdit.value).toBe(false)
    expect(lock.canTakeOver.value).toBe(false)

    free()
    await vi.advanceTimersByTimeAsync(1000)
    expect(lock.status.value).toBe('held')
    // Their edits are loaded before this person starts.
    expect(deps.reload).toHaveBeenCalledTimes(1)
    await lock.stop()
  })

  it('lets an owner take over', async () => {
    const { lock, deps } = setup({ heldByBob: true, role: 'owner' })
    await lock.start()
    expect(lock.canTakeOver.value).toBe(true)
    await lock.takeOver()
    expect(deps.breakLock).toHaveBeenCalled()
    expect(lock.status.value).toBe('held')
    await lock.stop()
  })

  it('keeps viewers read-only without asking for the lock', async () => {
    const { lock } = setup({ role: 'viewer' })
    await lock.start()
    expect(lock.status.value).toBe('viewer')
    expect(lock.canEdit.value).toBe(false)
  })

  it('goes read-only when the lock is lost, then regains it on request', async () => {
    const { lock, deps, takeByBob, free } = setup()
    await lock.start()
    takeByBob()
    expect(lock.status.value).toBe('lost')
    expect(lock.holder.value).toBe(BOB)
    expect(lock.canEdit.value).toBe(false)
    // Retries do not overwrite the kept edit.
    await lock.retry()
    expect(lock.status.value).toBe('lost')

    free()
    await lock.regain()
    expect(deps.reload).toHaveBeenCalled()
    expect(lock.status.value).toBe('held')
    await lock.stop()
  })

  it('treats a refused autosave as a lost lock', async () => {
    const { lock } = setup()
    await lock.start()
    lock.lose(locked())
    expect(lock.status.value).toBe('lost')
    expect(lock.holder.value).toBe(BOB)
  })
})
