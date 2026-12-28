import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { USAGE_LIMITS } from '@certinova/directory-client'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { manualTimers, recordingTransport } from '@/test/usage.ts'
import { queuedPayload } from './events.ts'
import { backoffMs, SENDER, UsageSender } from './sender.ts'

const source = { platform: 'web', os: 'linux', version: '2.0.0' } as const
const INSTALL = '00000000-0000-4000-8000-000000000001'

let db: TestDatabase
let time: number

beforeEach(async () => {
  db = await openTestDatabase()
  time = Date.now() + 60_000
})
afterEach(() => db.close())

async function queue(count: number, kind: 'generate' | 'app_opened' = 'generate') {
  for (let i = 0; i < count; i++) {
    const generate = kind === 'generate' ? { count: i + 1, format: 'pdf-zip' as const } : undefined
    await db.data.outbox.enqueue(kind, queuedPayload(source, INSTALL, generate))
  }
}

function sender(
  transport = recordingTransport(),
  options: { maySend?: () => boolean; random?: number } = {},
) {
  const timers = manualTimers()
  const instance = new UsageSender({
    outbox: () => db.data.outbox,
    transport: transport.transport,
    maySend: options.maySend ?? (() => true),
    now: () => time,
    random: () => options.random ?? 0.5,
    timers: timers.timers,
  })
  return { sender: instance, timers, ...transport }
}

describe('UsageSender', () => {
  it('sends in batches and clears the outbox', async () => {
    await queue(SENDER.batchSize + 3)
    const { sender: s, batches } = sender()
    await s.flush('start')
    expect(batches.map((b) => b.events.length)).toEqual([SENDER.batchSize, 3])
    expect(await db.data.outbox.count()).toBe(0)
    const [first] = batches[0]!.events
    expect(Object.keys(first!).sort()).toEqual(
      ['count', 'format', 'id', 'installId', 'kind', 'os', 'platform', 'time', 'version'].sort(),
    )
  })

  it('sends nothing until it may', async () => {
    await queue(2)
    let may = false
    const { sender: s, batches } = sender(undefined, { maySend: () => may })
    await s.flush('start')
    expect(batches).toHaveLength(0)
    may = true
    await s.flush('notice')
    expect(batches).toHaveLength(1)
  })

  it('keeps events after a network error and backs off with jitter', async () => {
    await queue(2)
    const t = recordingTransport(() => ({ kind: 'retry', retryAfterMs: null }))
    const { sender: s, batches, timers } = sender(t, { random: 0 })
    await s.flush('start')
    expect(await db.data.outbox.count()).toBe(2)
    expect(timers.delays()).toEqual([SENDER.backoffBaseMs / 2])
    await s.flush('interval')
    expect(batches).toHaveLength(1)

    time += SENDER.backoffBaseMs
    await s.flush('interval')
    expect(batches).toHaveLength(2)
    expect(timers.delays()).toEqual([SENDER.backoffBaseMs])

    // Back online: try at once.
    t.transport.respond = (events) => ({
      kind: 'sent',
      results: events.map(() => ({ status: 'duplicate' as const })),
    })
    await s.flush('online')
    expect(batches).toHaveLength(3)
    expect(await db.data.outbox.count()).toBe(0)
  })

  it('waits for Retry-After on 429, even when the browser comes online', async () => {
    await queue(1)
    const t = recordingTransport(() => ({ kind: 'retry', retryAfterMs: 120_000 }))
    const { sender: s, batches, timers } = sender(t, { random: 0 })
    await s.flush('start')
    expect(timers.delays()).toEqual([120_000])
    await s.flush('online')
    time += 119_000
    await s.flush('online')
    expect(batches).toHaveLength(1)
    time += 1000
    t.transport.respond = () => ({ kind: 'sent', results: [{ status: 'accepted' }] })
    timers.runAll()
    await s.flush('retry')
    expect(batches).toHaveLength(2)
    expect(await db.data.outbox.count()).toBe(0)
  })

  it('drops events the Worker rejected and a batch it refused', async () => {
    await queue(3)
    const t = recordingTransport((events) => ({
      kind: 'sent',
      results: events.map((_, i) => ({ status: i === 0 ? 'rejected' : 'accepted' }) as const),
    }))
    const { sender: s } = sender(t)
    await s.flush('start')
    expect(await db.data.outbox.count()).toBe(0)

    await queue(2)
    t.transport.respond = () => ({ kind: 'invalid' })
    await s.flush('start')
    expect(await db.data.outbox.count()).toBe(0)
  })

  it('drops malformed rows without sending them', async () => {
    await db.data.outbox.enqueue('generate', { ...source, installId: INSTALL, count: 0 })
    await db.data.outbox.enqueue('app_opened', { ...source, installId: 'not-a-uuid' })
    await queue(1, 'app_opened')
    const { sender: s, batches } = sender()
    await s.flush('start')
    expect(batches.flatMap((b) => b.events.map((e) => e.kind))).toEqual(['app_opened'])
    expect(await db.data.outbox.count()).toBe(0)
  })

  it('caps the outbox by age and size before sending', async () => {
    await queue(3)
    time += USAGE_LIMITS.maxAgeMs + 60_000
    const { sender: s, batches } = sender()
    await s.flush('start')
    expect(batches).toHaveLength(0)
    expect(await db.data.outbox.count()).toBe(0)
  })

  it('marks sends when the page is hidden as keepalive', async () => {
    await queue(1)
    const { sender: s, batches } = sender()
    await s.flush('hidden')
    expect(batches[0]?.keepalive).toBe(true)
  })

  it('does nothing without a transport', async () => {
    await queue(1)
    const s = new UsageSender({
      outbox: () => db.data.outbox,
      transport: null,
      maySend: () => true,
      now: () => time,
      random: () => 0,
      timers: manualTimers().timers,
    })
    await s.flush('start')
    expect(await db.data.outbox.count()).toBe(1)
  })
})

describe('backoffMs', () => {
  it('doubles up to the cap, with 50–100 % jitter', () => {
    expect(backoffMs(1, 0)).toBe(15_000)
    expect(backoffMs(1, 0.999_999)).toBe(30_000)
    expect(backoffMs(3, 0.5)).toBe(90_000)
    expect(backoffMs(30, 0.5)).toBe(SENDER.backoffMaxMs * 0.75)
  })
})
