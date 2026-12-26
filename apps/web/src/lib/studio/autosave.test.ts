import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutosave, type SaveStatus } from './autosave.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function deferred() {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('createAutosave', () => {
  it('saves the latest value once, after the delay', async () => {
    const save = vi.fn(async (_value: string) => {})
    const statuses: SaveStatus[] = []
    const autosave = createAutosave('a', {
      save,
      delay: 800,
      onChange: (status) => statuses.push(status),
    })
    autosave.change('b')
    await vi.advanceTimersByTimeAsync(500)
    autosave.change('c')
    await vi.advanceTimersByTimeAsync(500)
    expect(save).not.toHaveBeenCalled()
    expect(autosave.status).toBe('pending')
    await vi.advanceTimersByTimeAsync(300)
    expect(save).toHaveBeenCalledExactlyOnceWith('c')
    expect(autosave.status).toBe('saved')
    expect(statuses).toEqual(['pending', 'saving', 'saved'])
  })

  it('does nothing when the value goes back to the saved one', async () => {
    const save = vi.fn(async () => {})
    const autosave = createAutosave('a', { save })
    autosave.change('b')
    autosave.change('a')
    expect(autosave.status).toBe('saved')
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
  })

  it('saves again when the value changed during a save', async () => {
    const first = deferred()
    const save = vi.fn((value: string) => (value === 'b' ? first.promise : Promise.resolve()))
    const autosave = createAutosave('a', { save, delay: 100 })
    autosave.change('b')
    await vi.advanceTimersByTimeAsync(100)
    expect(autosave.status).toBe('saving')
    autosave.change('c')
    first.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(autosave.status).toBe('pending')
    await vi.advanceTimersByTimeAsync(100)
    expect(save.mock.calls.map(([value]) => value)).toEqual(['b', 'c'])
    expect(autosave.status).toBe('saved')
  })

  it('flushes at once and reports whether storage is current', async () => {
    const save = vi.fn(async () => {})
    const autosave = createAutosave('a', { save, delay: 10_000 })
    autosave.change('b')
    await expect(autosave.flush()).resolves.toBe(true)
    expect(save).toHaveBeenCalledOnce()
    await expect(autosave.flush()).resolves.toBe(true)
    expect(save).toHaveBeenCalledOnce()
  })

  it('shows an error and retries on the next change or flush', async () => {
    let fail = true
    const save = vi.fn(async () => {
      if (fail) throw new Error('disk full')
    })
    const autosave = createAutosave('a', { save, delay: 100 })
    autosave.change('b')
    await expect(autosave.flush()).resolves.toBe(false)
    expect(autosave.status).toBe('error')
    expect((autosave.error as Error).message).toBe('disk full')
    fail = false
    await expect(autosave.flush()).resolves.toBe(true)
    expect(autosave.status).toBe('saved')
  })

  it('takes a value marked as saved without writing it', async () => {
    const save = vi.fn(async () => {})
    const autosave = createAutosave('a', { save, delay: 100 })
    autosave.change('b')
    autosave.markSaved('restored')
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
    expect(autosave.status).toBe('saved')
    autosave.change('a')
    await vi.runAllTimersAsync()
    expect(save).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('does not let a running write override a value marked as saved', async () => {
    const write = deferred()
    const save = vi.fn(() => write.promise)
    const autosave = createAutosave('a', { save, delay: 0 })
    autosave.change('b')
    await vi.advanceTimersByTimeAsync(0)
    autosave.markSaved('c')
    write.resolve()
    await vi.advanceTimersByTimeAsync(0)
    autosave.change('c')
    expect(autosave.status).toBe('saved')
  })

  it('stops the timer on dispose', async () => {
    const save = vi.fn(async () => {})
    const autosave = createAutosave('a', { save, delay: 100 })
    autosave.change('b')
    autosave.dispose()
    await vi.runAllTimersAsync()
    expect(save).not.toHaveBeenCalled()
  })
})
