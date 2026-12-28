import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { USAGE_LIMITS } from '@certinova/directory-client'
import { MAX_ROWS } from '@/lib/recipients/table.ts'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { manualTimers, recordingTransport } from '@/test/usage.ts'
import { createUsageTracker, followPageLifecycle } from './tracker.ts'
import type { UsageTransport } from './transport.ts'

const source = { platform: 'web', os: 'windows', version: '2.1.0' } as const
const DAY = 86_400_000

let db: TestDatabase
let time: number

beforeEach(async () => {
  time = Date.UTC(2026, 11, 27, 23, 0)
  // Before opening: the database keeps the Date.now it sees then.
  vi.useFakeTimers({ toFake: ['Date'], now: time - 60_000 })
  db = await openTestDatabase()
})
afterEach(async () => {
  vi.useRealTimers()
  await db.close()
})

function tracker(transport: UsageTransport | null = recordingTransport().transport) {
  const timers = manualTimers()
  const instance = createUsageTracker({
    source,
    transport,
    now: () => time,
    random: () => 0.5,
    timers: timers.timers,
  })
  return { tracker: instance, timers }
}

const kinds = async () => (await db.data.outbox.due({ now: time })).map((event) => event.kind)

describe('createUsageTracker', () => {
  it('creates the install ID and queues one app_opened per UTC day', async () => {
    const { tracker: t } = tracker(null)
    await t.attach(db.data)
    const { installId } = await db.data.usage.install()
    expect(installId).toMatch(/^[0-9a-f-]{36}$/)
    expect(await kinds()).toEqual(['app_opened'])
    const [opened] = await db.data.outbox.due({ now: time })
    expect(opened!.payload).toEqual({ ...source, installId })

    t.detach()
    await t.attach(db.data)
    expect(await kinds()).toEqual(['app_opened'])

    // 23:00 UTC + 2 h is the next UTC day, whatever the local time zone.
    time += 2 * 60 * 60_000
    t.detach()
    await t.attach(db.data)
    expect(await kinds()).toEqual(['app_opened', 'app_opened'])
    expect((await db.data.usage.install()).installId).toBe(installId)
  })

  it('queues generate events from the issue reporter, plain and verifiable alike', async () => {
    const { tracker: t } = tracker(null)
    await t.attach(db.data)
    t.reporter.generate({ kind: 'plain', count: 12, format: 'png-zip' })
    t.reporter.generate({ kind: 'verifiable', count: 3, format: 'pdf-zip' })
    await vi.waitFor(async () => expect(await kinds()).toHaveLength(3))
    const events = await db.data.outbox.due({ now: time })
    expect(events.slice(1).map((event) => [event.kind, event.payload])).toEqual([
      ['generate', expect.objectContaining({ count: 12, format: 'png-zip' })],
      ['generate', expect.objectContaining({ count: 3, format: 'pdf-zip' })],
    ])
    expect(JSON.stringify(events)).not.toContain('verifiable')
  })

  it('sends nothing until the notice has been shown, then sends what queued', async () => {
    const { transport, batches } = recordingTransport()
    const { tracker: t, timers } = tracker(transport)
    await t.attach(db.data)
    expect(t.noticeVisible.value).toBe(true)
    t.reporter.generate({ kind: 'plain', count: 5, format: 'pdf-combined' })
    await vi.waitFor(async () => expect(await kinds()).toHaveLength(2))
    timers.runAll()
    await t.flush('interval')
    expect(batches).toHaveLength(0)

    await t.noticeShown()
    expect(batches).toHaveLength(1)
    expect(batches[0]!.events.map((event) => event.kind)).toEqual(['app_opened', 'generate'])
    expect(await db.data.outbox.count()).toBe(0)

    await t.dismissNotice()
    expect(t.noticeVisible.value).toBe(false)
    t.detach()
    await t.attach(db.data)
    expect(t.noticeVisible.value).toBe(false)
  })

  it('keeps queuing, bounded, when no directory is configured', async () => {
    const { tracker: t } = tracker(null)
    await t.attach(db.data)
    await t.noticeShown()
    for (let i = 0; i < USAGE_LIMITS.outboxSize + 5; i++) {
      await db.data.outbox.enqueue('generate', {})
    }
    t.reporter.generate({ kind: 'plain', count: 1, format: 'pdf-zip' })
    await vi.waitFor(async () => expect(await db.data.outbox.count()).toBe(USAGE_LIMITS.outboxSize))
  })

  it('ignores reports with no database open and never throws', async () => {
    const { tracker: t } = tracker()
    expect(() => t.reporter.generate({ kind: 'plain', count: 1, format: 'pdf-zip' })).not.toThrow()
    const broken = {
      outbox: db.data.outbox,
      usage: { ...db.data.usage, install: () => Promise.reject(new Error('closed')) },
    }
    await expect(t.attach(broken)).resolves.toBeUndefined()
    expect(t.noticeVisible.value).toBe(false)
  })

  it('counts no more than a recipient list can hold', () => {
    expect(MAX_ROWS).toBeLessThanOrEqual(USAGE_LIMITS.maxCount)
  })
})

describe('followPageLifecycle', () => {
  it('flushes on online, on hidden and on an interval, until stopped', () => {
    vi.useFakeTimers()
    const flush = vi.fn(async (_trigger: string) => undefined)
    let visibility: DocumentVisibilityState = 'visible'
    const doc = Object.defineProperty(new EventTarget(), 'visibilityState', {
      get: () => visibility,
    }) as unknown as Document
    const win = Object.assign(new EventTarget(), {
      setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
      clearInterval: (id: ReturnType<typeof setInterval>) => clearInterval(id),
    }) as unknown as Window
    const stop = followPageLifecycle({ flush }, { window: win, document: doc }, DAY)
    win.dispatchEvent(new Event('online'))
    doc.dispatchEvent(new Event('visibilitychange'))
    visibility = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(DAY)
    expect(flush.mock.calls.map(([trigger]) => trigger)).toEqual(['online', 'hidden', 'interval'])
    stop()
    win.dispatchEvent(new Event('online'))
    vi.advanceTimersByTime(DAY)
    expect(flush).toHaveBeenCalledTimes(3)
  })
})
