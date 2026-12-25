import { describe, expect, it, vi } from 'vitest'
import type { LockLostEvent, OpenResult, ReadyDatabase } from '@certinova/storage/web'
import { createDatabase } from './database.ts'

function fakeReady() {
  let listener: ((event: LockLostEvent) => void) | null = null
  const unsubscribe = vi.fn()
  const db = {
    kind: 'ready',
    onLockLost(next: (event: LockLostEvent) => void) {
      listener = next
      return unsubscribe
    },
  } as unknown as ReadyDatabase
  return { db, unsubscribe, loseLock: (event: LockLostEvent) => listener?.(event) }
}

describe('createDatabase', () => {
  it('goes from opening to ready', async () => {
    const { db } = fakeReady()
    const database = createDatabase({ open: async () => db })
    expect(database.state.value.status).toBe('opening')
    await database.start()
    expect(database.state.value).toEqual({ status: 'ready', db })
  })

  it('shows busy when another tab has it, and "Use here" takes it over', async () => {
    const { db } = fakeReady()
    const takeOver = vi.fn(async (): Promise<OpenResult> => db)
    const database = createDatabase({ open: async () => ({ kind: 'busy', takeOver }) })
    await database.start()

    const state = database.state.value
    expect(state).toMatchObject({ status: 'busy', cause: 'other-tab' })
    if (state.status !== 'busy') throw new Error('expected busy')
    await state.takeOver()
    expect(takeOver).toHaveBeenCalledOnce()
    expect(database.state.value).toEqual({ status: 'ready', db })
  })

  it('turns busy when the lock is lost and can take it back', async () => {
    const first = fakeReady()
    const second = fakeReady()
    const database = createDatabase({ open: async () => first.db })
    await database.start()

    first.loseLock({ takeOver: async () => second.db })
    const state = database.state.value
    expect(state).toMatchObject({ status: 'busy', cause: 'lock-lost' })
    if (state.status !== 'busy') throw new Error('expected busy')

    await state.takeOver()
    expect(first.unsubscribe).toHaveBeenCalledOnce()
    expect(database.state.value).toEqual({ status: 'ready', db: second.db })
  })

  it('reports an unsupported browser', async () => {
    const onUnsupported = vi.fn()
    const database = createDatabase({
      open: async () => ({ kind: 'unsupported', reason: 'no-opfs', message: 'No OPFS' }),
      onUnsupported,
    })
    await database.start()
    expect(database.state.value).toMatchObject({ status: 'unsupported', reason: 'no-opfs' })
    expect(onUnsupported).toHaveBeenCalledWith('no-opfs')
  })
})
