import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StorageError } from '../errors.ts'
import { LockKeeper, type DesignLock, type DesignLocksService } from './locks.ts'

const lock: DesignLock = {
  designId: 'd',
  teamId: 't',
  holder: 'me',
  acquiredAt: 0,
  expiresAt: 90_000,
}

function fakeLocks() {
  const renew = vi.fn<DesignLocksService['renew']>(async () => lock)
  const locks = {
    acquire: vi.fn<DesignLocksService['acquire']>(async () => lock),
    renew,
    release: vi.fn<DesignLocksService['release']>(async () => true),
  }
  return locks
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('LockKeeper', () => {
  it('renews every interval until stopped, then releases', async () => {
    const locks = fakeLocks()
    const keeper = new LockKeeper(locks, 'd', { now: () => Date.now() })
    expect(await keeper.start()).toBe(lock)
    expect(keeper.held).toBe(true)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(locks.renew).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(locks.renew).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(locks.renew).toHaveBeenCalledTimes(3)
    await keeper.stop()
    expect(locks.release).toHaveBeenCalledWith('d')
    expect(keeper.held).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(locks.renew).toHaveBeenCalledTimes(3)
  })

  it('reports at once when another member took the lock', async () => {
    const locks = fakeLocks()
    const onLost = vi.fn()
    const keeper = new LockKeeper(locks, 'd', { onLost, now: () => Date.now() })
    await keeper.start()
    locks.renew.mockRejectedValueOnce(
      new StorageError('design-lock-lost', 'taken', { reason: 'lock_lost', detail: 'other' }),
    )
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onLost).toHaveBeenCalledWith(expect.objectContaining({ detail: 'other' }))
    expect(keeper.held).toBe(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(locks.renew).toHaveBeenCalledTimes(1)
    await keeper.stop()
    expect(locks.release).not.toHaveBeenCalled()
  })

  it('keeps trying while offline, and gives up after the TTL', async () => {
    const locks = fakeLocks()
    const onLost = vi.fn()
    const onError = vi.fn()
    const keeper = new LockKeeper(locks, 'd', { onLost, onError, now: () => Date.now() })
    await keeper.start()
    locks.renew.mockRejectedValue(new StorageError('offline', 'The server cannot be reached'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(onError).toHaveBeenCalledTimes(2)
    expect(onLost).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(onLost).toHaveBeenCalledWith(expect.objectContaining({ code: 'design-lock-lost' }))
    expect(keeper.held).toBe(false)
  })

  it('recovers when the connection comes back in time', async () => {
    const locks = fakeLocks()
    const onLost = vi.fn()
    const keeper = new LockKeeper(locks, 'd', { onLost, now: () => Date.now() })
    await keeper.start()
    locks.renew.mockRejectedValueOnce(new StorageError('offline', 'x'))
    locks.renew.mockRejectedValueOnce(new StorageError('offline', 'x'))
    await vi.advanceTimersByTimeAsync(150_000)
    expect(onLost).not.toHaveBeenCalled()
    expect(keeper.held).toBe(true)
    await keeper.stop()
  })

  it('fails to start while someone else holds the lock', async () => {
    const locks = fakeLocks()
    locks.acquire.mockRejectedValueOnce(new StorageError('locked', 'busy', { detail: 'other' }))
    const keeper = new LockKeeper(locks, 'd')
    await expect(keeper.start()).rejects.toMatchObject({ code: 'locked' })
    expect(keeper.held).toBe(false)
  })
})
