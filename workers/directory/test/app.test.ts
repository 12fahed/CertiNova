import { describe, expect, it } from 'vitest'
import { createHarness, createTeam, errorCode } from './harness.ts'

describe('app', () => {
  it('reports health', async () => {
    const h = await createHarness()
    const response = await h.request('/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('answers unknown routes with the JSON error shape', async () => {
    const h = await createHarness()
    const response = await h.request('/nope')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: { code: 'not_found', message: 'no such route' },
    })
  })

  it('allows any origin on public reads', async () => {
    const h = await createHarness()
    const response = await h.request('/v1/directory-key', {
      headers: { origin: 'https://elsewhere.test' },
    })
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('allows only configured origins on account routes', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const preflight = (origin: string) =>
      h.request(`/v1/teams/${team.teamId}/keys`, {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST' },
      })
    const allowed = await preflight('https://app.test')
    expect(allowed.status).toBe(204)
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://app.test')
    expect(allowed.headers.get('access-control-allow-headers')).toContain('Authorization')
    const refused = await preflight('https://evil.test')
    expect(refused.headers.get('access-control-allow-origin')).toBeNull()

    const get = await h.request(`/v1/teams/${team.teamId}/keys`, {
      token: team.tokens.viewer,
      headers: { origin: 'https://verify.test' },
    })
    expect(get.headers.get('access-control-allow-origin')).toBe('https://verify.test')
    expect(get.headers.get('vary')).toContain('Origin')
  })

  it('rejects malformed JSON and unknown fields', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const path = `/v1/teams/${team.teamId}/domains`
    const broken = await h.request(path, {
      method: 'POST',
      body: '{nope',
      token: team.tokens.owner,
    })
    expect(broken.status).toBe(400)
    expect(await errorCode(broken)).toBe('invalid_json')
    const extra = await h.request(path, {
      method: 'POST',
      body: JSON.stringify({ domain: 'example.com', admin: true }),
      token: team.tokens.owner,
    })
    expect(await errorCode(extra)).toBe('invalid_body')
    const array = await h.request(path, { method: 'POST', body: '[]', token: team.tokens.owner })
    expect(await errorCode(array)).toBe('invalid_body')
  })

  it('refuses JSON bodies over the limit', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await h.request(`/v1/teams/${team.teamId}/domains`, {
      method: 'POST',
      body: JSON.stringify({ domain: 'x'.repeat(600 * 1024) }),
      token: team.tokens.owner,
    })
    expect(response.status).toBe(413)
    expect(await errorCode(response)).toBe('payload_too_large')
  })
})
