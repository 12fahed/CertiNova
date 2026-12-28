import { env } from 'cloudflare:workers'
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose'
import { beforeEach, describe, expect, it } from 'vitest'
import { ADMIN_STYLE, formatCount } from '../src/admin/page.ts'
import { accessHost, devBypassApplies, JwksAccessVerifier } from '../src/auth/access.ts'
import { MetricsService, parseUsageEvent } from '../src/services/metrics.ts'
import { D1MetricsStore } from '../src/stores/d1/metrics.ts'
import { MS_PER_DAY } from '../src/time.ts'
import { createHarness, NOW, TODAY } from './harness.ts'
import { clearMetrics, generate, opened } from './metrics-fixtures.ts'

const TEAM = 'certinova-test.cloudflareaccess.com'
const AUD = 'test-access-aud'
const CERTS = `https://${TEAM}/cdn-cgi/access/certs`

/** A local Access signing key and a fetch that serves its JWKS. */
async function accessKeys() {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'access-test', alg: 'RS256' }
  const fetch = (async (input: RequestInfo | URL) =>
    String(input instanceof Request ? input.url : input) === CERTS
      ? Response.json({ keys: [jwk] })
      : new Response('not found', { status: 404 })) as typeof globalThis.fetch
  const verifier = JwksAccessVerifier.fromOptions({ teamDomain: TEAM, audience: AUD, fetch })!

  async function token(
    options: { audience?: string; issuer?: string; expiresAt?: number; key?: CryptoKey } = {},
  ) {
    return new SignJWT({ email: 'admin@example.test', type: 'app' })
      .setProtectedHeader({ alg: 'RS256', kid: 'access-test' })
      .setIssuer(options.issuer ?? `https://${TEAM}`)
      .setAudience([options.audience ?? AUD])
      .setIssuedAt()
      .setExpirationTime(options.expiresAt ?? '5m')
      .sign(options.key ?? privateKey)
  }
  return { verifier, token }
}

const admin = (
  h: Awaited<ReturnType<typeof createHarness>>,
  token?: string,
  path = '/admin',
  bindings = {},
) =>
  h.request(path, {
    headers: token ? { 'cf-access-jwt-assertion': token } : {},
    bindings,
  })

beforeEach(clearMetrics)

describe('/admin access', () => {
  it('shows the page for a valid Access token only', async () => {
    const keys = await accessKeys()
    const h = await createHarness({ access: keys.verifier })
    const ok = await admin(h, await keys.token())
    expect(ok.status).toBe(200)
    expect(ok.headers.get('content-type')).toContain('text/html')

    const other = await generateKeyPair('RS256')
    for (const token of [
      undefined,
      'not-a-token',
      await keys.token({ audience: 'another-app' }),
      await keys.token({ issuer: 'https://other.cloudflareaccess.com' }),
      await keys.token({ expiresAt: Math.floor(NOW / 1000) - 3600 }),
      await keys.token({ key: other.privateKey }),
    ]) {
      const response = await admin(h, token)
      expect(response.status).toBe(403)
      const body = await response.text()
      expect(body).toBe('Forbidden')
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })

  it('fails closed when Access is not configured', async () => {
    const keys = await accessKeys()
    const h = await createHarness({ access: null })
    expect((await admin(h, await keys.token())).status).toBe(403)
    expect(JwksAccessVerifier.fromOptions({ teamDomain: '', audience: AUD })).toBeNull()
    expect(JwksAccessVerifier.fromOptions({ teamDomain: TEAM, audience: ' ' })).toBeNull()
  })

  it('honours the dev bypass on localhost only', async () => {
    const h = await createHarness({ access: null })
    const bypass = { ADMIN_DEV_BYPASS: 'true' }
    expect((await admin(h, undefined, 'http://localhost:8787/admin', bypass)).status).toBe(200)
    expect((await admin(h, undefined, 'http://127.0.0.1:8787/admin', bypass)).status).toBe(200)
    expect((await admin(h, undefined, '/admin', bypass)).status).toBe(403)
    expect((await admin(h, undefined, 'https://localhost.example.test/admin', bypass)).status).toBe(
      403,
    )
    expect((await admin(h, undefined, 'http://localhost:8787/admin', {})).status).toBe(403)
    expect(
      (await admin(h, undefined, 'http://localhost:8787/admin', { ADMIN_DEV_BYPASS: '1' })).status,
    ).toBe(403)
    expect(devBypassApplies('true', 'https://certinova-directory.example.workers.dev/admin')).toBe(
      false,
    )
  })

  it('reads the team domain with or without a scheme', () => {
    expect(accessHost('https://Team.cloudflareaccess.com/')).toBe('team.cloudflareaccess.com')
    expect(accessHost(TEAM)).toBe(TEAM)
    expect(accessHost('not a host')).toBeNull()
    expect(accessHost(undefined)).toBeNull()
  })
})

describe('/admin page', () => {
  async function seeded() {
    const keys = await accessKeys()
    const h = await createHarness({ access: keys.verifier })
    const store = new D1MetricsStore(env.METRICS)
    const install = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
    const at = (daysAgo: number) => NOW - daysAgo * MS_PER_DAY
    const rows = [
      generate({ installId: install(1), count: 1200, time: at(1) }),
      generate({ installId: install(2), count: 34, time: at(1), os: 'linux', format: 'png-zip' }),
      generate({ installId: install(1), count: 5, time: at(40), version: '1.9.0' }),
      opened({ installId: install(1), time: at(1) }),
      opened({ installId: install(3), time: at(1), platform: 'desktop', os: 'macos' }),
    ].map((event) => {
      const parsed = parseUsageEvent(event, event.time)
      if (!parsed.ok) throw new Error(parsed.reason)
      return parsed.row
    })
    await store.insert(rows)
    // The 40-day-old event was rolled up the night it arrived.
    await new MetricsService(store, () => at(39)).rollup()
    await new MetricsService(store, () => NOW).rollup()
    return { h, token: await keys.token() }
  }

  it('shows certificates and installs per day and month, split by dimension', async () => {
    const { h, token } = await seeded()
    const response = await admin(h, token)
    const page = await response.text()
    expect(page).toContain('<h1>CertiNova usage</h1>')
    expect(page).toMatch(/Certificates generated<\/span><strong>1,234<\/strong>/)
    expect(page).toMatch(/Active installs yesterday<\/span><strong>3<\/strong>/)
    const yesterday = new Date((TODAY - 1) * MS_PER_DAY).toISOString().slice(0, 10)
    expect(page).toContain(`<th scope="row">${yesterday}</th>`)
    expect(page).toContain('<th scope="row">2026-12</th>')
    expect(page).toContain('<th scope="row">2026-11</th>')
    expect(page).toContain('<caption>OS family</caption>')
    expect(page).toContain('<th scope="row">png-zip</th>')
    expect(page).toContain('<th scope="row">desktop</th>')
    expect(page).toContain('aria-current="page">Last 30 days')
    // The 40-day-old run is outside 30 days but inside the month table.
    expect(page).not.toContain('<th scope="row">1.9.0</th>')
    expect(await (await admin(h, token, '/admin?days=90')).text()).toContain(
      '<th scope="row">1.9.0</th>',
    )
  })

  it('sends no scripts and allows only its own style', async () => {
    const { h, token } = await seeded()
    const response = await admin(h, token)
    const page = await response.text()
    expect(page).not.toMatch(/<script|\son\w+=|https?:\/\/(?!www\.w3\.org)/i)
    const csp = response.headers.get('content-security-policy')!
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ADMIN_STYLE))
    const hash = btoa(String.fromCharCode(...new Uint8Array(digest)))
    expect(csp).toContain(`style-src 'sha256-${hash}'`)
    expect(page).toContain(`<style>${ADMIN_STYLE}</style>`)
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('formats numbers the same in every locale', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(999)).toBe('999')
    expect(formatCount(1234567)).toBe('1,234,567')
  })
})
