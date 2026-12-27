import {
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import worker from '../src/index.ts'
import {
  monthsBetween,
  MetricsService,
  parseUsageEvent,
  RAW_RETENTION_DAYS,
  ROLLUP_WINDOW_DAYS,
} from '../src/services/metrics.ts'
import { D1MetricsStore } from '../src/stores/d1/metrics.ts'
import type { UsageEventRow } from '../src/stores/types.ts'
import { MS_PER_DAY, toDay } from '../src/time.ts'
import { NOW, TODAY } from './harness.ts'
import { clearMetrics, generate, opened } from './metrics-fixtures.ts'

const store = new D1MetricsStore(env.METRICS)
const A = '00000000-0000-4000-8000-0000000000aa'
const B = '00000000-0000-4000-8000-0000000000bb'

function row(event: Record<string, unknown>, now = NOW): UsageEventRow {
  const parsed = parseUsageEvent(event, now)
  if (!parsed.ok) throw new Error(parsed.reason)
  return parsed.row
}

const at = (daysAgo: number, hour = 12) => (TODAY - daysAgo) * MS_PER_DAY + hour * 3_600_000

async function table(name: string, order: string) {
  return (await env.METRICS.prepare(`SELECT * FROM ${name} ORDER BY ${order}`).all()).results
}

async function snapshot() {
  return {
    totals: await table('daily_totals', 'day, kind, platform, os, version, format'),
    daily: await table('daily_installs', 'day, dimension, value'),
    monthly: await table('monthly_installs', 'month, dimension, value'),
  }
}

beforeEach(clearMetrics)

describe('nightly rollup', () => {
  it('totals per day, kind, platform, OS, version and format, with distinct installs', async () => {
    await store.insert([
      row(generate({ installId: A, count: 10, time: at(1) })),
      row(generate({ installId: A, count: 5, time: at(1, 13) })),
      row(generate({ installId: B, count: 7, time: at(1), os: 'linux' })),
      row(opened({ installId: A, time: at(1) })),
      row(opened({ installId: B, time: at(1), os: 'linux' })),
      row(generate({ installId: B, count: 3, time: at(0), format: 'png-zip' })),
    ])
    const run = await new MetricsService(store, () => NOW).rollup()
    expect(run).toEqual({
      ranAt: NOW,
      fromDay: TODAY - ROLLUP_WINDOW_DAYS,
      toDay: TODAY + 1,
      deleted: 0,
    })
    const { totals, daily, monthly } = await snapshot()
    const base = { platform: 'web', version: '2.0.0' }
    expect(totals).toEqual([
      {
        ...base,
        day: TODAY - 1,
        kind: 'app_opened',
        os: 'linux',
        format: '',
        events: 1,
        certificates: 0,
        installs: 1,
      },
      {
        ...base,
        day: TODAY - 1,
        kind: 'app_opened',
        os: 'windows',
        format: '',
        events: 1,
        certificates: 0,
        installs: 1,
      },
      {
        ...base,
        day: TODAY - 1,
        kind: 'generate',
        os: 'linux',
        format: 'pdf-zip',
        events: 1,
        certificates: 7,
        installs: 1,
      },
      {
        ...base,
        day: TODAY - 1,
        kind: 'generate',
        os: 'windows',
        format: 'pdf-zip',
        events: 2,
        certificates: 15,
        installs: 1,
      },
      {
        ...base,
        day: TODAY,
        kind: 'generate',
        os: 'windows',
        format: 'png-zip',
        events: 1,
        certificates: 3,
        installs: 1,
      },
    ])
    const installs = (rows: typeof daily, key: string, period: number | string) =>
      Object.fromEntries(
        rows
          .filter((r) => r[key] === period)
          .map((r) => [`${r['dimension'] as string}:${r['value'] as string}`, r['installs']]),
      )
    expect(installs(daily, 'day', TODAY - 1)).toEqual({
      'all:': 2,
      'format:pdf-zip': 2,
      'os:linux': 1,
      'os:windows': 1,
      'platform:web': 2,
      'version:2.0.0': 2,
    })
    expect(installs(monthly, 'month', '2026-12')).toMatchObject({ 'all:': 2, 'format:png-zip': 1 })
    expect(monthly.every((r) => r['month'] === '2026-12' || r['month'] === '2026-11')).toBe(true)
  })

  it('gives the same totals when it runs again', async () => {
    await store.insert([
      row(generate({ installId: A, time: at(2) })),
      row(opened({ installId: B, time: at(3) })),
    ])
    const service = new MetricsService(store, () => NOW)
    await service.rollup()
    const first = await snapshot()
    await service.rollup()
    expect(await snapshot()).toEqual(first)
  })

  it('counts events that arrive late in their own day', async () => {
    const service = new MetricsService(store, () => NOW)
    await store.insert([row(generate({ installId: A, count: 4, time: at(20) }))])
    await service.rollup()
    // An offline outbox delivers two more events for that day a week later.
    const later = NOW + 7 * MS_PER_DAY
    await store.insert([
      row(generate({ installId: B, count: 6, time: at(20) }), later),
      row(opened({ installId: B, time: at(20) }), later),
    ])
    await new MetricsService(store, () => later).rollup()
    const [day] = await store.generatedByDay(TODAY - 20, TODAY - 20)
    expect(day).toEqual({ day: TODAY - 20, events: 2, certificates: 10 })
    const [installs] = await store.installsByDay(TODAY - 20, TODAY - 20)
    expect(installs?.installs).toBe(2)
  })

  it('covers every day an accepted event can have', () => {
    const oldest = toDay(NOW - 30 * MS_PER_DAY)
    expect(oldest).toBeGreaterThanOrEqual(TODAY - ROLLUP_WINDOW_DAYS)
  })

  it('deletes raw events after 12 months and keeps the totals', async () => {
    const old = (TODAY - RAW_RETENTION_DAYS - 1) * MS_PER_DAY
    await store.insert([
      row(generate({ installId: A, count: 9, time: old }), old),
      row(
        generate({ installId: A, count: 2, time: at(RAW_RETENTION_DAYS - 1) }),
        NOW - 364 * MS_PER_DAY,
      ),
    ])
    // The day's totals were rolled up when the event was recent.
    await new MetricsService(store, () => old).rollup()
    const run = await new MetricsService(store, () => NOW).rollup()
    expect(run.deleted).toBe(1)
    const { results } = await env.METRICS.prepare('SELECT count FROM events').all()
    expect(results).toEqual([{ count: 2 }])
    expect(await store.generatedByDay(toDay(old), toDay(old))).toEqual([
      { day: toDay(old), events: 1, certificates: 9 },
    ])
  })

  it('splits a span of days into calendar months', () => {
    const day = (iso: string) => Date.parse(iso) / MS_PER_DAY
    expect(monthsBetween(day('2026-11-26'), day('2026-12-28'))).toEqual([
      { month: '2026-11', fromDay: day('2026-11-01'), toDay: day('2026-11-30') },
      { month: '2026-12', fromDay: day('2026-12-01'), toDay: day('2026-12-31') },
    ])
  })

  it('runs from the Worker’s scheduled handler', async () => {
    const now = Date.now()
    await store.insert([row(generate({ installId: A, count: 11, time: now - 1000 }), now)])
    const ctx = createExecutionContext()
    await worker.scheduled(createScheduledController({ cron: '17 3 * * *' }), env, ctx)
    await waitOnExecutionContext(ctx)
    expect(await store.generatedByDay(toDay(now), toDay(now))).toEqual([
      { day: toDay(now), events: 1, certificates: 11 },
    ])
    expect((await store.lastRun())?.toDay).toBe(toDay(now) + 1)
  })
})
