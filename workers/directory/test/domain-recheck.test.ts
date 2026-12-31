import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { DohResolver, DnsError } from '../src/dns/resolver.ts'
import { runScheduled } from '../src/scheduled.ts'
import { KeyService } from '../src/services/keys.ts'
import {
  DomainRecheckService,
  RECHECK,
  recheckResult,
  type RecheckRun,
} from '../src/services/domain-recheck.ts'
import type { DomainRow } from '../src/stores/types.ts'
import { MS_PER_DAY, toDay } from '../src/time.ts'
import { createHarness, createTeam, recordingLogger, registerKey, type Harness } from './harness.ts'

const DAY = MS_PER_DAY

async function verifiedDomain(h: Harness, teamId: string, domain: string, token = 'ab12') {
  await h.deps.stores.issuers.upsert(teamId, 'Team', h.clock.now)
  await h.deps.stores.domains.insert(row(teamId, domain, token), 10)
  await h.deps.stores.domains.markVerified(teamId, domain, h.clock.now, null)
  h.dns.records.set(`_certinova.${domain}`, [`certinova-verify=${token}`])
}

function row(teamId: string, domain: string, token: string): DomainRow {
  return {
    teamId,
    domain,
    token,
    status: 'pending',
    createdAt: 0,
    verifiedAt: null,
    lastCheckedAt: null,
    failedChecks: 0,
    lastFailedDay: null,
    recheckedAt: null,
  }
}

async function recheck(h: Harness): Promise<RecheckRun> {
  return new DomainRecheckService({
    domains: h.deps.stores.domains,
    dns: h.dns,
    clock: h.deps.clock,
    log: h.deps.log,
  }).run()
}

const get = async (h: Harness, teamId: string, domain: string) =>
  (await h.deps.stores.domains.get(teamId, domain))!

/** What the public key lookup shows, without the edge cache in between. */
async function publicDomains(h: Harness, keyId: string): Promise<string[]> {
  return (await new KeyService(h.deps).lookup(keyId))!.issuer.domains
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM domains').run()
})

describe('re-check rules', () => {
  const verified: DomainRow = {
    ...row('t', 'example.com', 'x'),
    status: 'verified',
    verifiedAt: 5,
    lastCheckedAt: 5,
  }
  const now = 100 * DAY + 3_600_000

  it('counts at most one failure per UTC day and un-verifies on the third day', () => {
    const first = recheckResult(verified, false, now)
    expect(first).toMatchObject({ status: 'verified', failedChecks: 1, lastFailedDay: 100 })
    const sameDay = recheckResult({ ...verified, ...first }, false, now + 3_600_000)
    expect(sameDay).toMatchObject({ status: 'verified', failedChecks: 1 })
    const second = recheckResult({ ...verified, ...first }, false, now + DAY)
    expect(second).toMatchObject({ status: 'verified', failedChecks: 2, lastFailedDay: 101 })
    const third = recheckResult({ ...verified, ...second }, false, now + 2 * DAY)
    expect(third).toMatchObject({
      status: 'failed',
      verifiedAt: null,
      failedChecks: 3,
      lastFailedDay: 102,
    })
  })

  it('resets the streak on success and keeps the first verified time', () => {
    const failing = { ...verified, failedChecks: 2, lastFailedDay: 99 }
    expect(recheckResult(failing, true, now)).toEqual({
      status: 'verified',
      verifiedAt: 5,
      lastCheckedAt: now,
      failedChecks: 0,
      lastFailedDay: null,
      recheckedAt: now,
    })
  })
})

describe('nightly domain re-check', () => {
  it('keeps a domain through two bad days and un-verifies it on the third', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    await verifiedDomain(h, team.teamId, 'example.com')
    expect(await publicDomains(h, keyId)).toEqual(['example.com'])

    h.dns.records.clear()
    for (const day of [1, 2]) {
      h.clock.now += DAY
      expect(await recheck(h)).toMatchObject({ checked: 1, failed: 1, unverified: 0 })
      expect(await get(h, team.teamId, 'example.com')).toMatchObject({
        status: 'verified',
        failedChecks: day,
      })
      expect(await publicDomains(h, keyId)).toEqual(['example.com'])
    }
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ checked: 1, unverified: 1 })
    expect(await get(h, team.teamId, 'example.com')).toMatchObject({
      status: 'failed',
      verifiedAt: null,
      failedChecks: 3,
      lastFailedDay: toDay(h.clock.now),
    })
    expect(await publicDomains(h, keyId)).toEqual([])
  })

  it('checks each domain at most once in 20 hours', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    expect((await recheck(h)).checked).toBe(1)
    h.clock.now += RECHECK.intervalMs - 1
    expect((await recheck(h)).checked).toBe(0)
    h.clock.now += 1
    expect((await recheck(h)).checked).toBe(1)
  })

  it('resets the failure streak when the record is back', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    const record = h.dns.records.get('_certinova.example.com')!
    h.dns.records.clear()
    h.clock.now += DAY
    await recheck(h)
    h.clock.now += DAY
    await recheck(h)
    h.dns.records.set('_certinova.example.com', record)
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ passed: 1 })
    expect(await get(h, team.teamId, 'example.com')).toMatchObject({
      status: 'verified',
      failedChecks: 0,
      lastFailedDay: null,
      lastCheckedAt: h.clock.now,
    })
  })

  it('does not count a DNS outage, and stops the run after three in a row', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (const name of ['a.example', 'b.example', 'c.example', 'd.example', 'e.example']) {
      await verifiedDomain(h, team.teamId, name)
    }
    h.dns.failing = true
    h.dns.lookups = 0
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ checked: 0, outages: RECHECK.maxOutages })
    expect(h.dns.lookups).toBe(RECHECK.maxOutages)
    const rows = await h.deps.stores.domains.listByTeam(team.teamId)
    expect(rows.every((domain) => domain.status === 'verified' && domain.failedChecks === 0)).toBe(
      true,
    )
    // The ones tried go to the back of the queue; the next run starts with the others.
    h.dns.failing = false
    expect(await recheck(h)).toMatchObject({ checked: 2, passed: 2 })
  })

  it('counts a SERVFAIL for the name as a failure', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    h.dns.servfail.add('_certinova.example.com')
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ failed: 1, outages: 0 })
    expect((await get(h, team.teamId, 'example.com')).failedChecks).toBe(1)
  })

  it('re-verifies an un-verified domain when its record comes back', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    await verifiedDomain(h, team.teamId, 'example.com')
    const record = h.dns.records.get('_certinova.example.com')!
    h.dns.records.clear()
    for (let i = 0; i < 3; i++) {
      h.clock.now += DAY
      await recheck(h)
    }
    expect(await publicDomains(h, keyId)).toEqual([])
    // Still failing: stays un-verified and keeps the day it was un-verified.
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ failed: 1 })
    const lastFailedDay = (await get(h, team.teamId, 'example.com')).lastFailedDay

    h.dns.records.set('_certinova.example.com', record)
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ reverified: 1 })
    expect(await get(h, team.teamId, 'example.com')).toMatchObject({
      status: 'verified',
      verifiedAt: h.clock.now,
      failedChecks: 0,
    })
    expect(lastFailedDay).toBe(toDay(h.clock.now) - 2)
    expect(await publicDomains(h, keyId)).toEqual(['example.com'])
  })

  it('stops trying to bring a domain back after 30 days', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    h.dns.records.clear()
    for (let i = 0; i < 3; i++) {
      h.clock.now += DAY
      await recheck(h)
    }
    h.clock.now += (RECHECK.comebackDays + 1) * DAY
    h.dns.lookups = 0
    expect((await recheck(h)).checked).toBe(0)
    expect(h.dns.lookups).toBe(0)
  })

  it('does not take back a domain another team has verified since', async () => {
    const h = await createHarness()
    const first = await createTeam(h)
    const second = await createTeam(h)
    await verifiedDomain(h, first.teamId, 'example.com', 'aa')
    h.dns.records.clear()
    for (let i = 0; i < 3; i++) {
      h.clock.now += DAY
      await recheck(h)
    }
    await verifiedDomain(h, second.teamId, 'example.com', 'bb')
    h.dns.records.set('_certinova.example.com', ['certinova-verify=aa', 'certinova-verify=bb'])
    h.clock.now += DAY
    expect(await recheck(h)).toMatchObject({ passed: 1, reverified: 0, skipped: 1 })
    expect((await get(h, first.teamId, 'example.com')).status).toBe('failed')
    expect((await get(h, second.teamId, 'example.com')).status).toBe('verified')
  })

  it('checks a bounded batch, least recently checked first', async () => {
    const h = await createHarness()
    const names: string[] = []
    for (let t = 0; t < 3; t++) {
      const team = await createTeam(h)
      for (let i = 0; i < 10; i++) {
        const name = `d${t}${i}.example`
        names.push(name)
        h.clock.now += 1000
        await verifiedDomain(h, team.teamId, name)
      }
    }
    h.clock.now += DAY
    const seen: string[] = []
    const dns = {
      txt: async (name: string) => {
        seen.push(name.replace('_certinova.', ''))
        return h.dns.txt(name)
      },
    }
    const run = await new DomainRecheckService({
      domains: h.deps.stores.domains,
      dns,
      clock: h.deps.clock,
      log: h.deps.log,
    }).run()
    expect(run.checked).toBe(RECHECK.batch)
    expect(seen).toEqual(names.slice(0, RECHECK.batch))
  })

  it('a manual check clears the nightly failure streak', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    const record = h.dns.records.get('_certinova.example.com')!
    h.dns.records.clear()
    h.clock.now += DAY
    await recheck(h)
    expect((await get(h, team.teamId, 'example.com')).failedChecks).toBe(1)
    h.dns.records.set('_certinova.example.com', record)
    h.clock.now += 30_000
    const response = await h.request(`/v1/teams/${team.teamId}/domains/example.com/check`, {
      method: 'POST',
      token: team.tokens.owner,
    })
    expect(response.status).toBe(200)
    expect(await get(h, team.teamId, 'example.com')).toMatchObject({
      status: 'verified',
      failedChecks: 0,
      lastFailedDay: null,
    })
  })

  it('runs from the scheduled handler and logs its counts', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await verifiedDomain(h, team.teamId, 'example.com')
    const { logger, events } = recordingLogger()
    h.clock.now += DAY
    await runScheduled('27 3 * * *', { ...h.deps, log: logger })
    expect(events).toEqual([
      expect.objectContaining({
        event: 'domain_recheck',
        fields: expect.objectContaining({ passed: 1 }),
      }),
    ])
  })
})

describe('DoH errors', () => {
  const resolver = (response: () => Response | Promise<Response>) =>
    new DohResolver('https://dns.test/dns-query', (async () => response()) as typeof fetch)

  it('marks unreachable resolvers and HTTP errors as outages', async () => {
    for (const make of [
      () => new Response('down', { status: 503 }),
      () => new Response('not json', { status: 200 }),
      () => Promise.reject(new TypeError('network')),
    ]) {
      const error = await resolver(make)
        .txt('_certinova.example.com')
        .catch((e: unknown) => e)
      expect(error).toBeInstanceOf(DnsError)
      expect((error as DnsError).outage).toBe(true)
    }
  })

  it('marks a DNS error answer as about the name', async () => {
    const error = await resolver(() => Response.json({ Status: 2 }))
      .txt('_certinova.example.com')
      .catch((e: unknown) => e)
    expect((error as DnsError).outage).toBe(false)
  })
})
