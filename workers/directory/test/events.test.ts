import { USAGE_LIMITS } from '@certinova/directory-client'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { createHarness, errorCode, jsonBody, NOW, TODAY } from './harness.ts'
import { clearMetrics, generate, METRICS_TABLES, opened } from './metrics-fixtures.ts'

const post = (h: Awaited<ReturnType<typeof createHarness>>, events: unknown, ip?: string) =>
  h.request('/v1/events', { ...jsonBody({ events }), ...(ip ? { ip } : {}) })

async function results(response: Response) {
  expect(response.status).toBe(200)
  return ((await response.json()) as { results: { status: string; reason?: string }[] }).results
}

beforeEach(clearMetrics)

describe('POST /v1/events', () => {
  it('stores valid events with only the allowed fields and no IP', async () => {
    const h = await createHarness()
    const run = generate({ count: 120, format: 'png-zip', os: 'macos' })
    const open = opened()
    expect(await results(await post(h, [run, open], '198.51.100.23'))).toEqual([
      { status: 'accepted' },
      { status: 'accepted' },
    ])
    const rows = await env.METRICS.prepare('SELECT * FROM events ORDER BY kind DESC').all()
    expect(rows.results).toEqual([
      {
        id: run.id,
        kind: 'generate',
        count: 120,
        format: 'png-zip',
        platform: 'web',
        os: 'macos',
        version: '2.0.0',
        install_id: run.installId,
        time: run.time,
        day: TODAY,
      },
      expect.objectContaining({ id: open.id, kind: 'app_opened', count: null, format: null }),
    ])
    // Neither the IP nor its day-salted hash reaches the metrics database.
    const ipHash = h.limits.eventsByIp.counts.keys().next().value!.replace(/^ip:/, '')
    expect(ipHash).toMatch(/^[0-9a-f]{32}$/)
    for (const table of METRICS_TABLES) {
      const dump = JSON.stringify(
        (await env.METRICS.prepare(`SELECT * FROM ${table}`).all()).results,
      )
      expect(dump).not.toContain('198.51.100.23')
      expect(dump).not.toContain(ipHash)
    }
  })

  it('stores an event once however often it is sent', async () => {
    const h = await createHarness()
    const event = generate()
    expect(await results(await post(h, [event, event]))).toEqual([
      { status: 'accepted' },
      { status: 'duplicate' },
    ])
    expect(await results(await post(h, [event, opened()]))).toEqual([
      { status: 'duplicate' },
      { status: 'accepted' },
    ])
    const { n } = (await env.METRICS.prepare('SELECT count(*) AS n FROM events').first<{
      n: number
    }>())!
    expect(n).toBe(2)
  })

  it('rejects impossible events one by one', async () => {
    const h = await createHarness()
    const cases: [string, unknown][] = [
      ['unknown_field', generate({ email: 'someone@example.test' })],
      ['unknown_field', { ...opened(), count: 3 }],
      ['unknown_field', generate({ userAgent: 'Mozilla/5.0' })],
      ['count', generate({ count: 0 })],
      ['count', generate({ count: USAGE_LIMITS.maxCount + 1 })],
      ['count', generate({ count: 2.5 })],
      ['count', generate({ count: '10' })],
      ['format', generate({ format: 'docx' })],
      ['format', generate({ format: undefined })],
      ['kind', generate({ kind: 'batch_issued' })],
      ['platform', generate({ platform: 'server' })],
      ['os', generate({ os: 'Windows 11' })],
      ['version', generate({ version: 'latest' })],
      ['version', generate({ version: `1.0.0-${'x'.repeat(40)}` })],
      ['id', generate({ id: 'not-a-uuid' })],
      ['install', generate({ installId: 'ABC' })],
      ['time', generate({ time: NOW + USAGE_LIMITS.maxSkewMs + 1 })],
      ['time', generate({ time: NOW - USAGE_LIMITS.maxAgeMs - 1 })],
      ['time', generate({ time: '2026-12-27' })],
      ['not_an_object', 'generate'],
    ]
    const answer = await results(
      await post(
        h,
        cases.map(([, event]) => event),
      ),
    )
    expect(answer).toEqual(cases.map(([reason]) => ({ status: 'rejected', reason })))
    const { n } = (await env.METRICS.prepare('SELECT count(*) AS n FROM events').first<{
      n: number
    }>())!
    expect(n).toBe(0)
  })

  it('accepts the edges of the time window and the count range', async () => {
    const h = await createHarness()
    const answer = await results(
      await post(h, [
        generate({ count: 1, time: NOW - USAGE_LIMITS.maxAgeMs }),
        generate({ count: USAGE_LIMITS.maxCount, time: NOW + USAGE_LIMITS.maxSkewMs }),
      ]),
    )
    expect(answer).toEqual([{ status: 'accepted' }, { status: 'accepted' }])
  })

  it('takes events from one install per request', async () => {
    const h = await createHarness()
    const answer = await results(
      await post(h, [
        opened(),
        opened({ installId: '00000000-0000-4000-8000-0000000000bb' }),
        generate(),
      ]),
    )
    expect(answer).toEqual([
      { status: 'accepted' },
      { status: 'rejected', reason: 'install_mismatch' },
      { status: 'accepted' },
    ])
  })

  it('refuses malformed requests as a whole', async () => {
    const h = await createHarness()
    const send = (body: string) =>
      h.request('/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      })
    expect((await send('{nope')).status).toBe(400)
    expect((await send('[]')).status).toBe(400)
    expect((await send(JSON.stringify({ events: [] }))).status).toBe(400)
    expect((await send(JSON.stringify({ events: [opened()], installId: 'x' }))).status).toBe(400)
    const many = Array.from({ length: USAGE_LIMITS.eventsPerRequest + 1 }, () => opened())
    expect((await send(JSON.stringify({ events: many }))).status).toBe(400)
    const large = JSON.stringify({
      events: [opened({ pad: 'x'.repeat(USAGE_LIMITS.requestBytes) })],
    })
    const tooLarge = await send(large)
    expect(tooLarge.status).toBe(413)
    expect(await errorCode(tooLarge)).toBe('payload_too_large')
  })

  it('rate-limits per install and per IP', async () => {
    const h = await createHarness()
    h.limits.eventsByInstall.limit = 1
    expect((await post(h, [opened()], '203.0.113.1')).status).toBe(200)
    const limited = await post(h, [generate()], '203.0.113.2')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(await errorCode(limited)).toBe('rate_limited')
    expect([...h.limits.eventsByInstall.counts.keys()]).toEqual([
      'install:00000000-0000-4000-8000-0000000000aa',
    ])

    h.limits.eventsByInstall.limit = Infinity
    h.limits.eventsByIp.limit = 2
    for (let i = 0; i < 2; i++) expect((await post(h, [opened()], '203.0.113.9')).status).toBe(200)
    expect((await post(h, [opened()], '203.0.113.9')).status).toBe(429)
    expect((await post(h, [opened()], '203.0.113.10')).status).toBe(200)
    for (const key of h.limits.eventsByIp.counts.keys()) expect(key).toMatch(/^ip:[0-9a-f]{32}$/)
  })

  it('allows the web app origins only', async () => {
    const h = await createHarness()
    const preflight = (origin: string) =>
      h.request('/v1/events', {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      })
    const allowed = await preflight('https://app.test')
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.test')
    expect(allowed.headers.get('access-control-allow-methods')).toContain('POST')
    const refused = await preflight('https://elsewhere.test')
    expect(refused.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('allows the desktop app origins on events and nowhere else', async () => {
    const h = await createHarness()
    const preflight = (path: string, origin: string) =>
      h.request(path, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      })
    for (const origin of ['tauri://localhost', 'http://tauri.localhost']) {
      const events = await preflight('/v1/events', origin)
      expect(events.headers.get('access-control-allow-origin')).toBe(origin)
      for (const path of ['/v1/reports', '/v1/teams/x/members']) {
        const other = await preflight(path, origin)
        expect(other.headers.get('access-control-allow-origin')).toBeNull()
      }
    }
    const response = await h.request('/v1/events', {
      method: 'POST',
      headers: { origin: 'tauri://localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ events: [opened({ platform: 'desktop' })] }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('tauri://localhost')
  })
})
