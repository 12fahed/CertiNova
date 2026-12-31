import { SignJWT } from 'jose'
import { describe, expect, it } from 'vitest'
import { SupabaseTeamAuthority } from '../src/auth/team-authority.ts'
import { JwksTokenVerifier } from '../src/auth/tokens.ts'
import { ApiError } from '../src/errors.ts'
import {
  ISSUER,
  JWKS_URL,
  createAuthKeys,
  createHarness,
  createTeam,
  errorCode,
  jsonBody,
} from './harness.ts'

async function failure(promise: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await promise
  } catch (error) {
    if (error instanceof ApiError) return { status: error.status, code: error.code }
    throw error
  }
  throw new Error('expected a failure')
}

describe('JWKS token verifier', () => {
  const userId = '0190a000-0000-7000-8000-000000000001'

  it('accepts a token signed by a key in the JWKS', async () => {
    const auth = await createAuthKeys()
    const verifier = new JwksTokenVerifier({
      jwksUrl: JWKS_URL,
      issuer: ISSUER,
      fetch: auth.jwksFetch,
    })
    expect(await verifier.verify(await auth.token(userId))).toEqual({ userId })
  })

  it('fetches the key set once and caches it', async () => {
    const auth = await createAuthKeys()
    const verifier = new JwksTokenVerifier({
      jwksUrl: JWKS_URL,
      issuer: ISSUER,
      fetch: auth.jwksFetch,
    })
    for (let i = 0; i < 3; i++) await verifier.verify(await auth.token(userId))
    expect(auth.jwksRequests()).toBe(1)
  })

  it('rejects expired, foreign and malformed tokens', async () => {
    const auth = await createAuthKeys()
    const other = await createAuthKeys()
    const verifier = new JwksTokenVerifier({
      jwksUrl: JWKS_URL,
      issuer: ISSUER,
      fetch: auth.jwksFetch,
    })
    const bad = [
      await auth.token(userId, { expiresIn: '-1m' }),
      await auth.token(userId, { audience: 'anon' }),
      await auth.token(userId, { issuer: 'https://other.test/auth/v1' }),
      await auth.token(userId, { kid: 'unknown' }),
      await other.token(userId),
      await auth.token('not-a-uuid'),
      'not.a.jwt',
    ]
    for (const token of bad) {
      expect(await failure(verifier.verify(token))).toEqual({ status: 401, code: 'invalid_token' })
    }
  })

  it('refuses HS256 tokens, even with the right claims', async () => {
    const auth = await createAuthKeys()
    const verifier = new JwksTokenVerifier({
      jwksUrl: JWKS_URL,
      issuer: ISSUER,
      fetch: auth.jwksFetch,
    })
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience('authenticated')
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('x'.repeat(32)))
    expect(await failure(verifier.verify(token))).toMatchObject({ status: 401 })
  })

  it('refuses anonymous accounts', async () => {
    const auth = await createAuthKeys()
    const verifier = new JwksTokenVerifier({
      jwksUrl: JWKS_URL,
      issuer: ISSUER,
      fetch: auth.jwksFetch,
    })
    const token = await auth.token(userId, { claims: { is_anonymous: true } })
    expect(await failure(verifier.verify(token))).toEqual({ status: 401, code: 'invalid_token' })
  })

  it('reports an unreachable key set as unavailable, not as a bad token', async () => {
    const auth = await createAuthKeys()
    const down = (async () => new Response('oops', { status: 500 })) as typeof fetch
    const verifier = new JwksTokenVerifier({ jwksUrl: JWKS_URL, issuer: ISSUER, fetch: down })
    expect(await failure(verifier.verify(await auth.token(userId)))).toEqual({
      status: 503,
      code: 'auth_unavailable',
    })
  })
})

describe('Supabase team authority', () => {
  const query = {
    accessToken: 'user-token',
    userId: '0190a000-0000-7000-8000-000000000001',
    teamId: '0190a000-0000-7000-8000-0000000000aa',
  }

  function authority(respond: (request: Request) => Response) {
    const seen: Request[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init)
      seen.push(request)
      return respond(request)
    }) as typeof fetch
    return {
      seen,
      authority: new SupabaseTeamAuthority({
        supabaseUrl: 'https://supabase.test',
        anonKey: 'test-anon-key',
        fetch: fetchImpl,
      }),
    }
  }

  it('reads the role with the user token so RLS applies', async () => {
    const { seen, authority: teams } = authority(() =>
      Response.json([{ role: 'admin', teams: { name: 'Physics Dept' } }]),
    )
    expect(await teams.membership(query)).toEqual({ role: 'admin', teamName: 'Physics Dept' })
    const url = new URL(seen[0]!.url)
    expect(url.pathname).toBe('/rest/v1/team_members')
    expect(url.searchParams.get('select')).toBe('role,teams(name)')
    expect(url.searchParams.get('team_id')).toBe(`eq.${query.teamId}`)
    expect(url.searchParams.get('user_id')).toBe(`eq.${query.userId}`)
    expect(seen[0]!.headers.get('authorization')).toBe('Bearer user-token')
    expect(seen[0]!.headers.get('apikey')).toBe('test-anon-key')
  })

  it('drops bidi and invisible characters from the team name', async () => {
    const tricky = `Bank\u202E\u2066 of\u200B\n  Example\uFEFF`
    const { authority: teams } = authority(() =>
      Response.json([{ role: 'owner', teams: { name: tricky } }]),
    )
    expect(await teams.membership(query)).toEqual({ role: 'owner', teamName: 'Bank of Example' })
  })

  it('returns null when RLS hides the row', async () => {
    const { authority: teams } = authority(() => Response.json([]))
    expect(await teams.membership(query)).toBeNull()
  })

  it('maps refused tokens and outages', async () => {
    const refused = authority(() => new Response('{}', { status: 401 })).authority
    expect(await failure(refused.membership(query))).toEqual({ status: 401, code: 'invalid_token' })
    const down = authority(() => new Response('{}', { status: 500 })).authority
    expect(await failure(down.membership(query))).toEqual({ status: 503, code: 'auth_unavailable' })
    const odd = authority(() => Response.json([{ role: 'superuser', teams: { name: 'x' } }]))
    expect(await failure(odd.authority.membership(query))).toMatchObject({ status: 503 })
  })
})

describe('team route auth', () => {
  it('needs a bearer token', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await h.request(`/v1/teams/${team.teamId}/keys`)
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toBe('Bearer')
    expect(await errorCode(response)).toBe('missing_token')
  })

  it('rejects a bad token before asking Supabase', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await h.request(`/v1/teams/${team.teamId}/keys`, { token: 'nope' })
    expect(response.status).toBe(401)
    expect(await errorCode(response)).toBe('invalid_token')
    expect(h.teams.calls).toBe(0)
  })

  it('refuses people outside the team', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await h.request(`/v1/teams/${team.teamId}/keys`, {
      token: team.tokens.outsider,
    })
    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe('not_member')
  })

  it('returns 404 for a team ID that is not a UUID', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await h.request('/v1/teams/not-a-team/keys', { token: team.tokens.owner })
    expect(response.status).toBe(404)
  })

  it('lets every member read and only owners and admins write', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (const role of ['owner', 'admin', 'editor', 'viewer'] as const) {
      const read = await h.request(`/v1/teams/${team.teamId}/domains`, { token: team.tokens[role] })
      expect(read.status, role).toBe(200)
    }
    for (const role of ['editor', 'viewer'] as const) {
      const write = await h.request(`/v1/teams/${team.teamId}/domains`, {
        ...jsonBody({ domain: 'example.com' }),
        token: team.tokens[role],
      })
      expect(write.status, role).toBe(403)
      expect(await errorCode(write)).toBe('forbidden')
    }
    for (const role of ['owner', 'admin'] as const) {
      const write = await h.request(`/v1/teams/${team.teamId}/domains`, {
        ...jsonBody({ domain: `${role}.example.com` }),
        token: team.tokens[role],
      })
      expect(write.status, role).toBe(201)
    }
  })

  it('copies the team name from Supabase on each call', async () => {
    const h = await createHarness()
    const team = await createTeam(h, 'Old Name')
    await h.request(`/v1/teams/${team.teamId}/keys`, { token: team.tokens.viewer })
    expect((await h.deps.stores.issuers.get(team.teamId))?.name).toBe('Old Name')
    h.teams.names.set(team.teamId, 'New Name')
    await h.request(`/v1/teams/${team.teamId}/keys`, { token: team.tokens.viewer })
    expect((await h.deps.stores.issuers.get(team.teamId))?.name).toBe('New Name')
  })

  it('limits writes per user', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    h.limits.writes.limit = 2
    const add = (n: number) =>
      h.request(`/v1/teams/${team.teamId}/domains`, {
        ...jsonBody({ domain: `d${n}.example.com` }),
        token: team.tokens.owner,
      })
    expect((await add(1)).status).toBe(201)
    expect((await add(2)).status).toBe(201)
    const limited = await add(3)
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBe('60')
    expect(await errorCode(limited)).toBe('rate_limited')
    // Another user has their own budget, and reads are not counted.
    const admin = await h.request(`/v1/teams/${team.teamId}/domains`, {
      ...jsonBody({ domain: 'admin.example.com' }),
      token: team.tokens.admin,
    })
    expect(admin.status).toBe(201)
    const read = await h.request(`/v1/teams/${team.teamId}/domains`, { token: team.tokens.owner })
    expect(read.status).toBe(200)
  })
  it('limits every team call per IP before the token check', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    h.limits.publicReads.limit = 1
    const read = () => h.request(`/v1/teams/${team.teamId}/keys`, { token: team.tokens.viewer })
    expect((await read()).status).toBe(200)
    const limited = await read()
    expect(limited.status).toBe(429)
    expect(await errorCode(limited)).toBe('rate_limited')
    const calls = h.teams.calls
    expect((await h.request(`/v1/teams/${team.teamId}/keys`, { token: 'nope' })).status).toBe(429)
    expect(h.teams.calls).toBe(calls)
  })
})
