import { registrationMessage } from '@certinova/directory-client'
import { base64UrlEncode } from '@certinova/record'
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose'
import { createApp } from '../src/app.ts'
import type {
  Membership,
  MembershipQuery,
  TeamAuthority,
  TeamRole,
} from '../src/auth/team-authority.ts'
import type { AccessVerifier } from '../src/auth/access.ts'
import { JwksTokenVerifier } from '../src/auth/tokens.ts'
import type { Bindings } from '../src/bindings.ts'
import { readConfig } from '../src/config.ts'
import { cryptoRandom, type Deps } from '../src/deps.ts'
import { DnsError, type DnsResolver } from '../src/dns/resolver.ts'
import { EdgeCache } from '../src/http/cache.ts'
import { DailySaltIpHasher } from '../src/limits/ip-hash.ts'
import type { RateLimiter } from '../src/limits/rate-limiter.ts'
import { silentLogger, type LogFields, type Logger } from '../src/log.ts'
import { directoryKeyFromSeed } from '../src/services/directory-key.ts'
import { MemoryObjectStore } from '../src/storage/object-store.ts'
import { d1Stores } from '../src/stores/d1/index.ts'
import { D1MetricsStore } from '../src/stores/d1/metrics.ts'
import { MS_PER_DAY } from '../src/time.ts'

export const ORIGIN = 'https://directory.test'
export const ISSUER = 'https://supabase.test/auth/v1'
export const JWKS_URL = 'https://supabase.test/auth/v1/.well-known/jwks.json'

/** A JWKS signing key like Supabase's, plus a fetch that serves it. */
export async function createAuthKeys() {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true })
  const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'ES256', use: 'sig' }
  let jwksRequests = 0
  const jwksFetch = (async (input: RequestInfo | URL) => {
    if (String(input instanceof Request ? input.url : input) !== JWKS_URL) {
      return new Response('not found', { status: 404 })
    }
    jwksRequests++
    return Response.json({ keys: [jwk] })
  }) as typeof fetch

  async function token(
    userId: string,
    options: {
      expiresIn?: string
      audience?: string
      issuer?: string
      kid?: string
      claims?: Record<string, unknown>
    } = {},
  ): Promise<string> {
    return new SignJWT({ role: 'authenticated', ...options.claims })
      .setProtectedHeader({ alg: 'ES256', kid: options.kid ?? 'test-key' })
      .setSubject(userId)
      .setIssuer(options.issuer ?? ISSUER)
      .setAudience(options.audience ?? 'authenticated')
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '1h')
      .sign(privateKey)
  }

  return { jwksFetch, token, jwksRequests: () => jwksRequests }
}

/** Team roles keyed by team and user. */
export class FakeTeamAuthority implements TeamAuthority {
  readonly roles = new Map<string, TeamRole>()
  readonly names = new Map<string, string>()
  calls = 0

  set(teamId: string, userId: string, role: TeamRole, name = 'Test Team'): void {
    this.roles.set(`${teamId}:${userId}`, role)
    this.names.set(teamId, name)
  }

  async membership({ teamId, userId }: MembershipQuery): Promise<Membership | null> {
    this.calls++
    const role = this.roles.get(`${teamId}:${userId}`)
    return role ? { role, teamName: this.names.get(teamId) ?? 'Test Team' } : null
  }
}

export class FakeDns implements DnsResolver {
  readonly records = new Map<string, string[]>()
  /** Names the resolver answers with SERVFAIL. */
  readonly servfail = new Set<string>()
  failing = false
  lookups = 0

  async txt(name: string): Promise<string[]> {
    this.lookups++
    if (this.failing) throw new DnsError('resolver down', { outage: true })
    if (this.servfail.has(name)) throw new DnsError('resolver status 2', { outage: false })
    return this.records.get(name) ?? []
  }
}

/** A logger that keeps events, for asserting on what a job reported. */
export function recordingLogger() {
  const events: { level: string; event: string; fields: LogFields | undefined }[] = []
  const logger: Logger = {
    info: (event, fields) => events.push({ level: 'info', event, fields }),
    warn: (event, fields) => events.push({ level: 'warn', event, fields }),
    error: (event, fields) => events.push({ level: 'error', event, fields }),
  }
  return { logger, events }
}

/** Allows `limit` calls per key; `limit: Infinity` never refuses. */
export class CountingLimiter implements RateLimiter {
  readonly counts = new Map<string, number>()
  constructor(public limit = Number.POSITIVE_INFINITY) {}

  async allow(key: string): Promise<boolean> {
    const count = (this.counts.get(key) ?? 0) + 1
    this.counts.set(key, count)
    return count <= this.limit
  }
}

export interface Harness {
  readonly deps: Deps
  readonly teams: FakeTeamAuthority
  readonly dns: FakeDns
  readonly objects: MemoryObjectStore
  readonly limits: {
    publicReads: CountingLimiter
    writes: CountingLimiter
    reports: CountingLimiter
    eventsByIp: CountingLimiter
    eventsByInstall: CountingLimiter
  }
  readonly auth: Awaited<ReturnType<typeof createAuthKeys>>
  readonly clock: { now: number }
  /** A path, or a full URL for another host. `bindings` override the test env. */
  request(path: string, init?: RequestOptions): Promise<Response>
}

export type RequestOptions = RequestInit & {
  token?: string
  ip?: string
  bindings?: Partial<Bindings>
}

export interface HarnessOptions {
  readonly access?: AccessVerifier | null
}

/** A fixed day (2026-12-27) so day numbers in tests are stable. */
export const NOW = Date.UTC(2026, 11, 27, 12)
export const TODAY = Math.floor(NOW / MS_PER_DAY)

export async function createHarness(options: HarnessOptions = {}): Promise<Harness> {
  const auth = await createAuthKeys()
  const teams = new FakeTeamAuthority()
  const dns = new FakeDns()
  const objects = new MemoryObjectStore()
  const clock = { now: NOW }
  const limits = {
    publicReads: new CountingLimiter(),
    writes: new CountingLimiter(),
    reports: new CountingLimiter(),
    eventsByIp: new CountingLimiter(),
    eventsByInstall: new CountingLimiter(),
  }
  const stores = d1Stores(env.DB)
  const config = readConfig(env)
  const deps: Deps = {
    config,
    stores,
    metrics: new D1MetricsStore(env.METRICS),
    access: options.access ?? null,
    backups: { ok: false, reason: 'not_configured' },
    reconcile: { ok: false, reason: 'not_configured' },
    objects,
    dns,
    teams,
    limits,
    clock: () => clock.now,
    random: cryptoRandom,
    log: silentLogger,
    cache: new EdgeCache(caches.default),
    ipHasher: new DailySaltIpHasher(stores.salts, cryptoRandom),
    directoryKey: directoryKeyFromSeed(env.DIRECTORY_SIGNING_KEY),
    tokens: new JwksTokenVerifier({ jwksUrl: JWKS_URL, issuer: ISSUER, fetch: auth.jwksFetch }),
  }
  const app = createApp(() => deps)

  async function request(
    path: string,
    { token, ip, headers, bindings, ...init }: RequestOptions = {},
  ): Promise<Response> {
    const all = new Headers(headers)
    if (token) all.set('authorization', `Bearer ${token}`)
    all.set('cf-connecting-ip', ip ?? '192.0.2.1')
    const ctx = createExecutionContext()
    const url = path.startsWith('http') ? path : `${ORIGIN}${path}`
    const response = await app.fetch(
      new Request(url, { ...init, headers: all }),
      { ...env, ...bindings },
      ctx,
    )
    await waitOnExecutionContext(ctx)
    return response
  }

  return { deps, teams, dns, objects, limits, auth, clock, request }
}

export function jsonBody(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }
}

/** A device key as the web app makes it: non-extractable Web Crypto Ed25519. */
export async function createDeviceKey() {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)
  const publicKey = base64UrlEncode(raw)

  async function sign(message: Uint8Array): Promise<Uint8Array> {
    return new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, message))
  }

  async function proof(teamId: string, issuedAt: number) {
    const message = new TextEncoder().encode(registrationMessage(teamId, publicKey, issuedAt))
    return { publicKey, issuedAt, signature: base64UrlEncode(await sign(message)) }
  }

  return { publicKey, raw, sign, proof }
}

export async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error?: { code?: string } }
  return body.error?.code ?? `<no error code, status ${response.status}>`
}

/** A signed-in team with one member of each role. */
export async function createTeam(h: Harness, name = 'Test Team') {
  const teamId = crypto.randomUUID()
  const users = {
    owner: crypto.randomUUID(),
    admin: crypto.randomUUID(),
    editor: crypto.randomUUID(),
    viewer: crypto.randomUUID(),
    outsider: crypto.randomUUID(),
  }
  for (const role of ['owner', 'admin', 'editor', 'viewer'] as const) {
    h.teams.set(teamId, users[role], role, name)
  }
  const tokens = {
    owner: await h.auth.token(users.owner),
    admin: await h.auth.token(users.admin),
    editor: await h.auth.token(users.editor),
    viewer: await h.auth.token(users.viewer),
    outsider: await h.auth.token(users.outsider),
  }
  return { teamId, users, tokens }
}

/** Registers a fresh device key for the team and returns its key ID. */
export async function registerKey(
  h: Harness,
  team: Awaited<ReturnType<typeof createTeam>>,
  label = 'Laptop',
) {
  const device = await createDeviceKey()
  const response = await h.request(`/v1/teams/${team.teamId}/keys`, {
    ...jsonBody({ ...(await device.proof(team.teamId, h.clock.now)), label }),
    token: team.tokens.owner,
  })
  if (response.status !== 201) throw new Error(`register failed: ${await response.text()}`)
  const { key } = (await response.json()) as { key: { keyId: string } }
  return { device, keyId: key.keyId }
}
