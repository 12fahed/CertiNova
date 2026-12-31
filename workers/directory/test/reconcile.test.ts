import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { reconcileSetup } from '../src/reconcile/config.ts'
import {
  SupabaseTeamStates,
  TeamStatesError,
  type TeamStateRow,
  type TeamStateSource,
} from '../src/reconcile/team-states.ts'
import { runScheduled } from '../src/scheduled.ts'
import { KeyService } from '../src/services/keys.ts'
import { RECONCILE, ReconcileService, type ReconcileRun } from '../src/services/reconcile.ts'
import type { Bindings } from '../src/bindings.ts'
import {
  createDeviceKey,
  createHarness,
  createTeam,
  jsonBody,
  recordingLogger,
  registerKey,
  TODAY,
  type Harness,
} from './harness.ts'

type Team = Awaited<ReturnType<typeof createTeam>>

/** What Supabase would answer, keyed by team ID. Teams it was not told about are unknown. */
class FakeTeamStates implements TeamStateSource {
  readonly teams = new Map<string, TeamStateRow>()
  failing: TeamStatesError | null = null
  calls: string[][] = []

  active(team: Team, ...without: (keyof Team['users'])[]): void {
    const members = (['owner', 'admin', 'editor', 'viewer'] as const)
      .filter((role) => !without.includes(role))
      .map((role) => team.users[role])
    this.teams.set(team.teamId, { teamId: team.teamId, state: 'active', memberIds: members })
  }

  deleted(team: Team): void {
    this.teams.set(team.teamId, { teamId: team.teamId, state: 'deleted', memberIds: [] })
  }

  async states(teamIds: readonly string[]): Promise<TeamStateRow[]> {
    this.calls.push([...teamIds])
    if (this.failing) throw this.failing
    return teamIds.flatMap((id) => this.teams.get(id) ?? [])
  }
}

function reconcile(h: Harness, source: TeamStateSource): Promise<ReconcileRun> {
  return new ReconcileService({
    issuers: h.deps.stores.issuers,
    keys: h.deps.stores.keys,
    source,
    clock: h.deps.clock,
    log: h.deps.log,
  }).run()
}

/** Registers a key as the admin, so its creator differs from the owner's keys. */
async function adminKey(h: Harness, team: Team): Promise<string> {
  const device = await createDeviceKey()
  const response = await h.request(`/v1/teams/${team.teamId}/keys`, {
    ...jsonBody({ ...(await device.proof(team.teamId, h.clock.now)), label: 'Admin laptop' }),
    token: team.tokens.admin,
  })
  if (response.status !== 201) throw new Error(`register failed: ${await response.text()}`)
  return ((await response.json()) as { key: { keyId: string } }).key.keyId
}

const key = async (h: Harness, keyId: string) => (await h.deps.stores.keys.get(keyId))!
const lookup = async (h: Harness, keyId: string) => (await new KeyService(h.deps).lookup(keyId))!

beforeEach(async () => {
  // Teams from other tests are not due, so each test sees only its own.
  await env.DB.prepare('UPDATE issuers SET reconciled_at = 9e15').run()
})

describe('reconcile', () => {
  it('keeps the keys of current members and marks the team reconciled', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const source = new FakeTeamStates()
    source.active(team)
    expect(await reconcile(h, source)).toEqual({
      teams: 1,
      retired: 0,
      deletedTeams: 0,
      unknownTeams: 0,
      stopped: null,
    })
    expect(await key(h, keyId)).toMatchObject({ status: 'active', retiredReason: null })
    expect(await reconcile(h, source)).toMatchObject({ teams: 0 })
    h.clock.now += RECONCILE.intervalMs + 1
    expect(await reconcile(h, source)).toMatchObject({ teams: 1 })
  })

  it('retires the keys of a member who left, from today', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId: ownerKey } = await registerKey(h, team)
    const leftKey = await adminKey(h, team)
    const source = new FakeTeamStates()
    source.active(team, 'admin')
    expect(await reconcile(h, source)).toMatchObject({ teams: 1, retired: 1 })
    expect(await key(h, ownerKey)).toMatchObject({ status: 'active' })
    expect(await key(h, leftKey)).toMatchObject({
      status: 'retired',
      retiredAt: h.clock.now,
      retiredReason: 'member_left',
    })
    expect(await lookup(h, leftKey)).toMatchObject({
      status: 'retired',
      retiredOn: TODAY,
      retiredReason: 'member_left',
    })
  })

  it('retires every active key of a deleted team and leaves the others as they are', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId: active } = await registerKey(h, team, 'Active')
    const { keyId: retired } = await registerKey(h, team, 'Retired')
    const { keyId: compromised } = await registerKey(h, team, 'Compromised')
    const keys = h.deps.stores.keys
    await keys.setStatus(retired, 'retired', h.clock.now - 5000, null)
    await keys.setStatus(compromised, 'compromised', null, TODAY - 3)
    const source = new FakeTeamStates()
    source.deleted(team)
    h.clock.now += 60_000
    expect(await reconcile(h, source)).toMatchObject({ retired: 1, deletedTeams: 1 })
    expect(await key(h, active)).toMatchObject({
      status: 'retired',
      retiredAt: h.clock.now,
      retiredReason: 'team_deleted',
    })
    expect(await key(h, retired)).toMatchObject({
      status: 'retired',
      retiredAt: h.clock.now - 65_000,
      retiredReason: null,
    })
    expect(await key(h, compromised)).toMatchObject({
      status: 'compromised',
      compromisedFrom: TODAY - 3,
      retiredAt: null,
      retiredReason: null,
    })
  })

  it('never un-retires, even when the member comes back', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const keyId = await adminKey(h, team)
    const source = new FakeTeamStates()
    source.active(team, 'admin')
    await reconcile(h, source)
    source.active(team)
    h.clock.now += RECONCILE.intervalMs + 1
    expect(await reconcile(h, source)).toMatchObject({ teams: 1, retired: 0 })
    expect(await key(h, keyId)).toMatchObject({ status: 'retired', retiredReason: 'member_left' })
  })

  it('leaves teams Supabase never saw alone', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    expect(await reconcile(h, new FakeTeamStates())).toMatchObject({
      teams: 1,
      retired: 0,
      unknownTeams: 1,
    })
    expect(await key(h, keyId)).toMatchObject({ status: 'active' })
  })

  it('stops when Supabase does not answer and tries those teams again', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const source = new FakeTeamStates()
    source.deleted(team)
    source.failing = new TeamStatesError('unreachable')
    expect(await reconcile(h, source)).toMatchObject({ teams: 0, stopped: 'unreachable' })
    expect(await key(h, keyId)).toMatchObject({ status: 'active' })
    source.failing = null
    expect(await reconcile(h, source)).toMatchObject({ teams: 1, retired: 1, stopped: null })
  })

  it('asks about 100 teams per call, oldest reconcile first', async () => {
    const h = await createHarness()
    const ids = Array.from({ length: 150 }, () => crypto.randomUUID())
    await env.DB.batch(
      ids.map((id, i) =>
        env.DB.prepare(
          'INSERT INTO issuers (team_id, name, created_at, updated_at, reconciled_at) VALUES (?1, ?2, 0, 0, ?3)',
        ).bind(id, 'Team', i === 0 ? null : i),
      ),
    )
    const source = new FakeTeamStates()
    expect(await reconcile(h, source)).toMatchObject({ teams: 150, unknownTeams: 150 })
    expect(source.calls.map((call) => call.length)).toEqual([100, 50])
    expect(source.calls[0]![0]).toBe(ids[0])
    expect(source.calls[0]![1]).toBe(ids[1])
  })

  it('runs from its cron, and is skipped without a token', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await registerKey(h, team)
    const off = recordingLogger()
    await runScheduled('37 3 * * *', { ...h.deps, log: off.logger })
    expect(off.events).toEqual([
      { level: 'warn', event: 'reconcile_skipped', fields: { reason: 'not_configured' } },
    ])

    const source = new FakeTeamStates()
    source.deleted(team)
    const on = recordingLogger()
    await runScheduled('37 3 * * *', {
      ...h.deps,
      reconcile: { ok: true, source },
      log: on.logger,
    })
    expect(on.events.map((event) => event.event)).toEqual(['key_retired', 'reconcile'])
    expect(on.events.at(-1)?.fields).toMatchObject({ teams: 1, retired: 1 })
  })
})

describe('SupabaseTeamStates', () => {
  const teamA = '0190f000-0000-7000-8000-000000000001'
  const userA = '0190f000-0000-7000-8000-0000000000a1'

  function states(respond: (request: Request) => Response | Promise<Response>) {
    const requests: Request[] = []
    const source = new SupabaseTeamStates({
      supabaseUrl: 'https://supabase.test',
      anonKey: 'test-anon-key',
      token: 'test-reconcile-token',
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init)
        requests.push(request.clone())
        return respond(request)
      }) as typeof fetch,
    })
    return { source, requests }
  }

  it('calls the RPC as anon with the token and reads the rows', async () => {
    const { source, requests } = states(() =>
      Response.json([{ team_id: teamA, state: 'active', member_ids: [userA] }]),
    )
    expect(await source.states([teamA])).toEqual([
      { teamId: teamA, state: 'active', memberIds: [userA] },
    ])
    const [request] = requests
    expect(request!.url).toBe('https://supabase.test/rest/v1/rpc/directory_reconcile')
    expect(request!.method).toBe('POST')
    expect(request!.headers.get('apikey')).toBe('test-anon-key')
    expect(request!.headers.get('authorization')).toBeNull()
    expect(await request!.json()).toEqual({ token: 'test-reconcile-token', team_ids: [teamA] })
  })

  it('does not call for no teams and refuses more than 100', async () => {
    const { source, requests } = states(() => Response.json([]))
    expect(await source.states([])).toEqual([])
    expect(requests).toHaveLength(0)
    await expect(source.states(Array.from({ length: 101 }, () => teamA))).rejects.toThrow(
      RangeError,
    )
  })

  it('fails on refusals, outages and answers it cannot trust', async () => {
    const cases: [() => Response | Promise<Response>, string][] = [
      [() => new Response('no', { status: 401 }), 'refused'],
      [() => new Response('no', { status: 403 }), 'refused'],
      [() => new Response('down', { status: 503 }), 'unreachable'],
      [() => Promise.reject(new TypeError('network')), 'unreachable'],
      [() => new Response('not json'), 'malformed'],
      [() => Response.json([{ team_id: teamA, state: 'gone', member_ids: [] }]), 'malformed'],
      [() => Response.json([{ team_id: teamA, state: 'active', member_ids: [1] }]), 'malformed'],
      [
        () => Response.json([{ team_id: crypto.randomUUID(), state: 'deleted', member_ids: [] }]),
        'malformed',
      ],
    ]
    for (const [respond, reason] of cases) {
      await expect(states(respond).source.states([teamA])).rejects.toMatchObject({ reason })
    }
  })

  it('is configured only with Supabase and a token', () => {
    const base = { ...env } as Bindings
    expect(reconcileSetup(base)).toEqual({ ok: false, reason: 'not_configured' })
    expect(reconcileSetup({ ...base, DIRECTORY_RECONCILE_TOKEN: '  ' }).ok).toBe(false)
    expect(reconcileSetup({ ...base, DIRECTORY_RECONCILE_TOKEN: 'test-reconcile-token' }).ok).toBe(
      true,
    )
  })
})
