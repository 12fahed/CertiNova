import { describe, expect, it, vi } from 'vitest'
import type { UsageEvent } from '@certinova/directory-client'
import { fetchTransport, retryAfterMs } from './transport.ts'

const event: UsageEvent = {
  id: '0190a000-0000-7000-8000-000000000001',
  kind: 'app_opened',
  platform: 'web',
  os: 'linux',
  version: '2.0.0',
  installId: '00000000-0000-4000-8000-000000000001',
  time: 1,
}

const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  vi.fn(async () => Response.json(body, { status, headers }))

describe('fetchTransport', () => {
  it('posts the batch without cookies or referrer', async () => {
    const fetch = answer(200, { results: [{ status: 'accepted' }] })
    const transport = fetchTransport('https://directory.test/', fetch)
    expect(await transport.send([event], { keepalive: true })).toEqual({
      kind: 'sent',
      results: [{ status: 'accepted' }],
    })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://directory.test/v1/events')
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    expect(JSON.parse(init.body as string)).toEqual({ events: [event] })
  })

  it('drops a refused request and retries everything else', async () => {
    const send = (fetch: typeof globalThis.fetch) =>
      fetchTransport('https://directory.test', fetch, () => 0).send([event], { keepalive: false })
    expect(await send(answer(400))).toEqual({ kind: 'invalid' })
    expect(await send(answer(413))).toEqual({ kind: 'invalid' })
    expect(await send(answer(429, {}, { 'retry-after': '60' }))).toEqual({
      kind: 'retry',
      retryAfterMs: 60_000,
    })
    expect(await send(answer(503))).toEqual({ kind: 'retry', retryAfterMs: null })
    expect(await send(answer(404))).toEqual({ kind: 'retry', retryAfterMs: null })
    expect(
      await send(
        vi.fn(async () => {
          throw new TypeError('offline')
        }),
      ),
    ).toEqual({ kind: 'retry', retryAfterMs: null })
    // A 200 that does not answer each event is not trusted.
    expect(await send(answer(200, { results: [] }))).toEqual({ kind: 'retry', retryAfterMs: null })
    expect(await send(answer(200, { results: [{ status: 'maybe' }] }))).toMatchObject({
      kind: 'retry',
    })
  })

  it('reads Retry-After as seconds or a date', () => {
    expect(retryAfterMs('120', 0)).toBe(120_000)
    expect(retryAfterMs('Thu, 01 Jan 1970 00:01:00 GMT', 30_000)).toBe(30_000)
    expect(retryAfterMs('soon', 0)).toBeNull()
    expect(retryAfterMs(null, 0)).toBeNull()
  })
})
