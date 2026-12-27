import { describe, expect, it } from 'vitest'
import { DohResolver, joinTxt } from '../src/dns/resolver.ts'
import { LIMITS } from '../src/limits.ts'
import { normaliseDomain } from '../src/services/domains.ts'
import {
  createHarness,
  createTeam,
  errorCode,
  jsonBody,
  registerKey,
  type Harness,
} from './harness.ts'

type Team = Awaited<ReturnType<typeof createTeam>>

interface DomainJson {
  domain: string
  status: string
  record: { type: string; name: string; value: string }
  verifiedAt: string | null
}

async function addDomain(h: Harness, team: Team, domain: string) {
  return h.request(`/v1/teams/${team.teamId}/domains`, {
    ...jsonBody({ domain }),
    token: team.tokens.owner,
  })
}

async function check(h: Harness, team: Team, domain: string) {
  return h.request(`/v1/teams/${team.teamId}/domains/${encodeURIComponent(domain)}/check`, {
    method: 'POST',
    token: team.tokens.owner,
  })
}

function publish(h: Harness, record: DomainJson['record']): void {
  h.dns.records.set(record.name, [...(h.dns.records.get(record.name) ?? []), record.value])
}

describe('domain names', () => {
  it('normalises to lower-case ASCII', () => {
    expect(normaliseDomain(' Example.COM. ')).toBe('example.com')
    expect(normaliseDomain('bücher.example')).toBe('xn--bcher-kva.example')
    expect(normaliseDomain('xn--bcher-kva.example')).toBe('xn--bcher-kva.example')
    expect(normaliseDomain('sub-domain.example.co.uk')).toBe('sub-domain.example.co.uk')
  })

  it('refuses IPs, wildcards, single labels and URLs', () => {
    for (const input of [
      '',
      '192.0.2.1',
      '0x7f.1',
      '[::1]',
      '*.example.com',
      'localhost',
      'example',
      'https://example.com',
      'example.com/path',
      'example.com:443',
      'user@example.com',
      '-bad.example.com',
      'under_score.example.com',
      `${'a'.repeat(64)}.example.com`,
      'a b.example.com',
    ]) {
      expect(normaliseDomain(input), input).toBeNull()
    }
  })
})

describe('domain verification', () => {
  it('adds a domain and returns the TXT record to publish', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await addDomain(h, team, 'Example.com')
    expect(response.status).toBe(201)
    const { domain } = (await response.json()) as { domain: DomainJson }
    expect(domain).toMatchObject({ domain: 'example.com', status: 'pending', verifiedAt: null })
    expect(domain.record.type).toBe('TXT')
    expect(domain.record.name).toBe('_certinova.example.com')
    expect(domain.record.value).toMatch(/^certinova-verify=[0-9a-f]{32}$/)

    const again = await addDomain(h, team, 'example.com')
    expect(again.status).toBe(200)
    expect(((await again.json()) as { domain: DomainJson }).domain.record).toEqual(domain.record)
  })

  it('refuses invalid names', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const response = await addDomain(h, team, '*.example.com')
    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe('domain_invalid')
  })

  it('verifies when the token is in DNS and fails when it is not', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { domain } = (await (await addDomain(h, team, 'example.com')).json()) as {
      domain: DomainJson
    }
    const missing = await check(h, team, 'example.com')
    expect(((await missing.json()) as { domain: DomainJson }).domain.status).toBe('failed')

    h.clock.now += LIMITS.domainCheckIntervalMs
    h.dns.records.set(domain.record.name, ['v=spf1 -all', domain.record.value])
    const found = await check(h, team, 'example.com')
    expect(found.status).toBe(200)
    expect(((await found.json()) as { domain: DomainJson }).domain).toMatchObject({
      status: 'verified',
      verifiedAt: new Date(h.clock.now).toISOString(),
    })

    // Removing the record un-verifies on the next check.
    h.clock.now += LIMITS.domainCheckIntervalMs
    h.dns.records.delete(domain.record.name)
    const lost = await check(h, team, 'example.com')
    expect(((await lost.json()) as { domain: DomainJson }).domain).toMatchObject({
      status: 'failed',
      verifiedAt: null,
    })
  })

  it('throttles re-checks', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await addDomain(h, team, 'example.com')
    await check(h, team, 'example.com')
    h.clock.now += 10_000
    const soon = await check(h, team, 'example.com')
    expect(soon.status).toBe(429)
    expect(soon.headers.get('retry-after')).toBe('20')
    expect(await errorCode(soon)).toBe('check_too_soon')
  })

  it('reports DNS failures without changing the status', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await addDomain(h, team, 'example.com')
    h.dns.failing = true
    const response = await check(h, team, 'example.com')
    expect(response.status).toBe(502)
    expect(await errorCode(response)).toBe('dns_unavailable')
    expect((await h.deps.stores.domains.get(team.teamId, 'example.com'))?.status).toBe('pending')
  })

  it('keeps a verified domain with one team while its record is published', async () => {
    const h = await createHarness()
    const first = await createTeam(h)
    const second = await createTeam(h)
    const a = ((await (await addDomain(h, first, 'example.com')).json()) as { domain: DomainJson })
      .domain
    const b = ((await (await addDomain(h, second, 'example.com')).json()) as { domain: DomainJson })
      .domain
    publish(h, a.record)
    await check(h, first, 'example.com')

    publish(h, b.record)
    const taken = await check(h, second, 'example.com')
    expect(taken.status).toBe(409)
    expect(await errorCode(taken)).toBe('domain_taken')

    // The first team's record goes away: the domain moves to the second team.
    h.dns.records.set(b.record.name, [b.record.value])
    h.clock.now += LIMITS.domainCheckIntervalMs
    const moved = await check(h, second, 'example.com')
    expect(((await moved.json()) as { domain: DomainJson }).domain.status).toBe('verified')
    expect((await h.deps.stores.domains.get(first.teamId, 'example.com'))?.status).toBe('failed')
    expect(await h.deps.stores.domains.verifiedNames(first.teamId)).toEqual([])
  })

  it('lists and deletes domains', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    await addDomain(h, team, 'b.example.com')
    await addDomain(h, team, 'a.example.com')
    const list = await h.request(`/v1/teams/${team.teamId}/domains`, { token: team.tokens.viewer })
    const { domains } = (await list.json()) as { domains: DomainJson[] }
    expect(domains.map((d) => d.domain)).toEqual(['a.example.com', 'b.example.com'])

    const path = `/v1/teams/${team.teamId}/domains/a.example.com`
    expect((await h.request(path, { method: 'DELETE', token: team.tokens.viewer })).status).toBe(
      403,
    )
    expect((await h.request(path, { method: 'DELETE', token: team.tokens.owner })).status).toBe(204)
    const gone = await h.request(path, { method: 'DELETE', token: team.tokens.owner })
    expect(gone.status).toBe(404)
    expect(await errorCode(gone)).toBe('domain_not_found')
  })

  it('caps domains per team', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (let i = 0; i < LIMITS.domainsPerTeam; i++) {
      expect((await addDomain(h, team, `d${i}.example.com`)).status).toBe(201)
    }
    const full = await addDomain(h, team, 'one-more.example.com')
    expect(full.status).toBe(409)
    expect(await errorCode(full)).toBe('domain_limit')
  })

  it('shows verified domains in key lookups right after a check', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const lookup = async () =>
      (
        (await (await h.request(`/v1/keys/${keyId}`)).json()) as {
          key: { issuer: { domains: string[] } }
        }
      ).key.issuer.domains
    expect(await lookup()).toEqual([])
    const { domain } = (await (await addDomain(h, team, 'example.com')).json()) as {
      domain: DomainJson
    }
    h.dns.records.set(domain.record.name, [domain.record.value])
    await check(h, team, 'example.com')
    expect(await lookup()).toEqual(['example.com'])
  })
})

describe('DNS over HTTPS resolver', () => {
  function resolver(body: unknown, status = 200) {
    const seen: URL[] = []
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new URL(String(input)))
      expect(new Headers(init?.headers).get('accept')).toBe('application/dns-json')
      return Response.json(body, { status })
    }) as typeof fetch
    return { seen, dns: new DohResolver('https://dns.test/dns-query', fetchImpl) }
  }

  it('asks for TXT records and joins split strings', async () => {
    const { seen, dns } = resolver({
      Status: 0,
      Answer: [
        { type: 5, data: 'alias.example.com.' },
        { type: 16, data: '"certinova-verify=" "abc"' },
        { type: 16, data: '"say \\"hi\\""' },
      ],
    })
    expect(await dns.txt('_certinova.example.com')).toEqual(['certinova-verify=abc', 'say "hi"'])
    expect(seen[0]!.searchParams.get('name')).toBe('_certinova.example.com')
    expect(seen[0]!.searchParams.get('type')).toBe('TXT')
  })

  it('treats NXDOMAIN as no records and other failures as errors', async () => {
    expect(await resolver({ Status: 3 }).dns.txt('x.example.com')).toEqual([])
    await expect(resolver({ Status: 2 }).dns.txt('x.example.com')).rejects.toThrow('status 2')
    await expect(resolver({}, 500).dns.txt('x.example.com')).rejects.toThrow('500')
  })

  it('reads unquoted data as is', () => {
    expect(joinTxt('plain')).toBe('plain')
  })
})
