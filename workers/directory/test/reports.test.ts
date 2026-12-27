import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { BindingRateLimiter } from '../src/limits/rate-limiter.ts'
import { LIMITS } from '../src/limits.ts'
import { createHarness, createTeam, errorCode, jsonBody, registerKey } from './harness.ts'

describe('reports', () => {
  it('stores a report about a key with a hashed reporter', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const response = await h.request('/v1/reports', {
      ...jsonBody({ keyId, reason: 'impersonation', message: '  Not our university.  ' }),
      ip: '198.51.100.7',
    })
    expect(response.status).toBe(201)
    const { report } = (await response.json()) as { report: { id: string } }
    const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ?1')
      .bind(report.id)
      .first<Record<string, unknown>>()
    expect(row).toMatchObject({
      key_id: keyId,
      team_id: null,
      reason: 'impersonation',
      message: 'Not our university.',
      status: 'open',
    })
    expect(row!['reporter_hash']).toMatch(/^[0-9a-f]{32}$/)
    expect(JSON.stringify(row)).not.toContain('198.51.100.7')
  })

  it('accepts a team as the target', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await h.request(`/v1/teams/${team.teamId}/keys`, { token: team.tokens.viewer })
    const response = await h.request('/v1/reports', {
      ...jsonBody({ teamId: team.teamId.toUpperCase(), reason: 'spam' }),
    })
    expect(response.status).toBe(201)
  })

  it('validates the target, reason and message', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    for (const body of [
      { reason: 'spam' },
      { keyId, teamId: team.teamId, reason: 'spam' },
      { keyId, reason: 'nope' },
      { keyId, reason: 'spam', message: 'x'.repeat(LIMITS.reportMessageLength + 1) },
      { teamId: 'not-a-uuid', reason: 'spam' },
      { keyId, reason: 'spam', email: 'someone@example.test' },
    ]) {
      const response = await h.request('/v1/reports', jsonBody(body))
      expect(response.status, JSON.stringify(body).slice(0, 80)).toBe(400)
    }
    const unknown = await h.request(
      '/v1/reports',
      jsonBody({ keyId: '0011223344556677', reason: 'spam' }),
    )
    expect(unknown.status).toBe(404)
    expect(await errorCode(unknown)).toBe('report_target_not_found')
  })

  it('caps reports per reporter per day', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const send = (ip: string) =>
      h.request('/v1/reports', { ...jsonBody({ keyId, reason: 'other' }), ip })
    for (let i = 0; i < LIMITS.reportsPerReporterPerDay; i++) {
      expect((await send('203.0.113.9')).status).toBe(201)
    }
    const capped = await send('203.0.113.9')
    expect(capped.status).toBe(429)
    expect(await errorCode(capped)).toBe('report_limit')
    expect((await send('203.0.113.10')).status).toBe(201)
  })

  it('rate-limits reports per IP', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    h.limits.reports.limit = 1
    expect((await h.request('/v1/reports', jsonBody({ keyId, reason: 'spam' }))).status).toBe(201)
    const limited = await h.request('/v1/reports', jsonBody({ keyId, reason: 'spam' }))
    expect(limited.status).toBe(429)
    expect(await errorCode(limited)).toBe('rate_limited')
  })
})

describe('public rate limits', () => {
  it('limits public reads per hashed IP, never the raw IP', async () => {
    const h = await createHarness()
    h.limits.publicReads.limit = 2
    const read = (ip: string) => h.request('/v1/keys/0011223344556677', { ip })
    expect((await read('192.0.2.50')).status).toBe(404)
    expect((await read('192.0.2.50')).status).toBe(404)
    const limited = await read('192.0.2.50')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect((await read('192.0.2.51')).status).toBe(404)
    const keys = [...h.limits.publicReads.counts.keys()]
    expect(keys.every((key) => /^ip:[0-9a-f]{32}$/.test(key))).toBe(true)
  })

  it('keeps one salt per day and drops older ones', async () => {
    const h = await createHarness()
    const salts = h.deps.stores.salts
    const first = await salts.forDay(99_000, 'a')
    expect(await salts.forDay(99_000, 'b')).toBe(first)
    await salts.forDay(99_001, 'c')
    const days = await env.DB.prepare('SELECT day FROM ip_salts ORDER BY day').all<{
      day: number
    }>()
    expect(days.results.map((row) => row.day)).toEqual([99_001])
  })

  it('uses the Workers rate-limit binding from wrangler.toml', async () => {
    expect(env.RL_PUBLIC).toBeDefined()
    const limiter = new BindingRateLimiter(env.RL_REPORT)
    const results: boolean[] = []
    for (let i = 0; i < 6; i++) results.push(await limiter.allow('ip:binding-test'))
    expect(results).toEqual([true, true, true, true, true, false])
    expect(await new BindingRateLimiter(undefined).allow('x')).toBe(true)
  })
})
