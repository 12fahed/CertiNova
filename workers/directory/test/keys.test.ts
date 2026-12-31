import { base64UrlEncode, deriveKeyId } from '@certinova/record'
import { describe, expect, it } from 'vitest'
import { toHex } from '../src/encoding.ts'
import { LIMITS } from '../src/limits.ts'
import {
  NOW,
  TODAY,
  createDeviceKey,
  createHarness,
  createTeam,
  errorCode,
  jsonBody,
  registerKey,
  type Harness,
} from './harness.ts'

type Team = Awaited<ReturnType<typeof createTeam>>

async function register(h: Harness, team: Team, body: Record<string, unknown>, token?: string) {
  return h.request(`/v1/teams/${team.teamId}/keys`, {
    ...jsonBody(body),
    token: token ?? team.tokens.owner,
  })
}

describe('key registration', () => {
  it('registers a key with proof of possession and derives its ID', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const device = await createDeviceKey()
    const response = await register(h, team, {
      ...(await device.proof(team.teamId, NOW - 60_000)),
      label: '  Office laptop ',
    })
    expect(response.status).toBe(201)
    const { key } = (await response.json()) as { key: Record<string, unknown> }
    expect(key).toEqual({
      keyId: toHex(deriveKeyId(device.raw)),
      publicKey: device.publicKey,
      label: 'Office laptop',
      status: 'active',
      createdAt: new Date(NOW).toISOString(),
      createdBy: team.users.owner,
      retiredAt: null,
      retiredReason: null,
      compromisedFrom: null,
    })
  })

  it('lets admins register and refuses editors and viewers', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (const role of ['editor', 'viewer'] as const) {
      const device = await createDeviceKey()
      const response = await register(
        h,
        team,
        { ...(await device.proof(team.teamId, NOW)), label: 'x' },
        team.tokens[role],
      )
      expect(response.status).toBe(403)
    }
    const device = await createDeviceKey()
    const response = await register(
      h,
      team,
      { ...(await device.proof(team.teamId, NOW)), label: 'x' },
      team.tokens.admin,
    )
    expect(response.status).toBe(201)
  })

  it('refuses the same public key twice, in any team', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const other = await createTeam(h)
    const device = await createDeviceKey()
    const body = { ...(await device.proof(team.teamId, NOW)), label: 'x' }
    expect((await register(h, team, body)).status).toBe(201)
    const again = await register(h, team, body)
    expect(again.status).toBe(409)
    expect(await errorCode(again)).toBe('key_exists')
    const elsewhere = await register(h, other, {
      ...(await device.proof(other.teamId, NOW)),
      label: 'x',
    })
    expect(await errorCode(elsewhere)).toBe('key_exists')
  })

  it('refuses a proof for another team, another key or a tampered message', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const other = await createTeam(h)
    const device = await createDeviceKey()
    const second = await createDeviceKey()

    const otherTeam = await register(h, team, {
      ...(await device.proof(other.teamId, NOW)),
      label: 'x',
    })
    expect(await errorCode(otherTeam)).toBe('proof_invalid')

    const proof = await device.proof(team.teamId, NOW)
    const swapped = await register(h, team, { ...proof, publicKey: second.publicKey, label: 'x' })
    expect(await errorCode(swapped)).toBe('proof_invalid')

    const shifted = await register(h, team, { ...proof, issuedAt: NOW + 1, label: 'x' })
    expect(await errorCode(shifted)).toBe('proof_invalid')
  })

  it('refuses proofs older or newer than five minutes', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const device = await createDeviceKey()
    for (const issuedAt of [NOW - LIMITS.proofWindowMs - 1, NOW + LIMITS.proofWindowMs + 1]) {
      const response = await register(h, team, {
        ...(await device.proof(team.teamId, issuedAt)),
        label: 'x',
      })
      expect(response.status).toBe(400)
      expect(await errorCode(response)).toBe('proof_expired')
    }
  })

  it('validates the body', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const device = await createDeviceKey()
    const proof = await device.proof(team.teamId, NOW)
    const cases = [
      { ...proof, label: '' },
      { ...proof, label: 'x'.repeat(65) },
      { ...proof, label: 'bad\u0000label' },
      { ...proof, label: 'x', publicKey: base64UrlEncode(new Uint8Array(31)) },
      { ...proof, label: 'x', signature: 'short' },
      { ...proof, label: 'x', issuedAt: '1' },
      { publicKey: proof.publicKey, label: 'x' },
    ]
    for (const body of cases) {
      const response = await register(h, team, body)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await errorCode(response)).toBe('invalid_body')
    }
  })

  it('caps active keys per team; retired keys do not count', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const keys: string[] = []
    for (let i = 0; i < LIMITS.activeKeysPerTeam; i++) keys.push((await registerKey(h, team)).keyId)
    const device = await createDeviceKey()
    const body = async () => ({ ...(await device.proof(team.teamId, NOW)), label: 'x' })
    const full = await register(h, team, await body())
    expect(full.status).toBe(409)
    expect(await errorCode(full)).toBe('key_limit')

    await h.request(`/v1/teams/${team.teamId}/keys/${keys[0]}/retire`, {
      method: 'POST',
      token: team.tokens.owner,
    })
    expect((await register(h, team, await body())).status).toBe(201)
  })

  it('lists the team keys for every member', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team, 'Laptop')
    await registerKey(h, await createTeam(h))
    const response = await h.request(`/v1/teams/${team.teamId}/keys`, { token: team.tokens.viewer })
    const { keys } = (await response.json()) as { keys: { keyId: string; label: string }[] }
    expect(keys.map((key) => [key.keyId, key.label])).toEqual([[keyId, 'Laptop']])
  })
})

describe('key lifecycle', () => {
  async function action(h: Harness, team: Team, keyId: string, verb: string, body?: object) {
    return h.request(`/v1/teams/${team.teamId}/keys/${keyId}/${verb}`, {
      ...(body ? jsonBody(body) : { method: 'POST' }),
      token: team.tokens.admin,
    })
  }

  it('retires a key once; repeating is harmless', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    h.clock.now = NOW + 1000
    const first = await action(h, team, keyId, 'retire')
    expect(first.status).toBe(200)
    const { key } = (await first.json()) as { key: { status: string; retiredAt: string } }
    expect(key).toMatchObject({ status: 'retired', retiredAt: new Date(NOW + 1000).toISOString() })
    h.clock.now = NOW + 5000
    const again = (await (await action(h, team, keyId, 'retire')).json()) as {
      key: { retiredAt: string }
    }
    expect(again.key.retiredAt).toBe(new Date(NOW + 1000).toISOString())
  })

  it('marks a key compromised from a day and only ever moves the day earlier', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const first = await action(h, team, keyId, 'compromise', { from: TODAY - 10 })
    expect(first.status).toBe(200)
    expect(((await first.json()) as { key: unknown }).key).toMatchObject({
      status: 'compromised',
      compromisedFrom: TODAY - 10,
    })
    const later = await action(h, team, keyId, 'compromise', { from: TODAY - 5 })
    expect(later.status).toBe(409)
    expect(await errorCode(later)).toBe('compromise_later')
    const same = await action(h, team, keyId, 'compromise', { from: TODAY - 10 })
    expect(same.status).toBe(200)
    const earlier = await action(h, team, keyId, 'compromise', { from: TODAY - 20 })
    expect(((await earlier.json()) as { key: unknown }).key).toMatchObject({
      compromisedFrom: TODAY - 20,
    })
  })

  it('refuses a compromise day in the future and retiring a compromised key', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const future = await action(h, team, keyId, 'compromise', { from: TODAY + 1 })
    expect(await errorCode(future)).toBe('invalid_body')
    await action(h, team, keyId, 'compromise', { from: TODAY })
    const retire = await action(h, team, keyId, 'retire')
    expect(retire.status).toBe(409)
    expect(await errorCode(retire)).toBe('key_compromised')
  })

  it('compromises a retired key and keeps its retire date', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    await action(h, team, keyId, 'retire')
    const response = await action(h, team, keyId, 'compromise', { from: TODAY })
    expect(((await response.json()) as { key: unknown }).key).toMatchObject({
      status: 'compromised',
      retiredAt: new Date(NOW).toISOString(),
    })
  })

  it('hides keys of other teams', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const other = await createTeam(h)
    const { keyId } = await registerKey(h, other)
    const response = await action(h, team, keyId, 'retire')
    expect(response.status).toBe(404)
    expect(await errorCode(response)).toBe('key_not_found')
    expect((await action(h, team, 'zz', 'retire')).status).toBe(404)
  })
})

describe('public key lookup', () => {
  it('returns the key, its status and the issuer with verified domains', async () => {
    const h = await createHarness()
    const team = await createTeam(h, 'Physics Department')
    const { keyId, device } = await registerKey(h, team)
    await h.deps.stores.domains.insert(
      {
        teamId: team.teamId,
        domain: 'physics.example.edu',
        token: 't',
        status: 'pending',
        createdAt: NOW,
        verifiedAt: null,
        lastCheckedAt: null,
        failedChecks: 0,
        lastFailedDay: null,
        recheckedAt: null,
      },
      10,
    )
    await h.deps.stores.domains.markVerified(team.teamId, 'physics.example.edu', NOW, null)

    const response = await h.request(`/v1/keys/${keyId}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe(
      'public, max-age=60, stale-while-revalidate=600',
    )
    expect(response.headers.get('etag')).toMatch(/^"[0-9a-f]{32}"$/)
    expect(await response.json()).toEqual({
      key: {
        keyId,
        publicKey: device.publicKey,
        status: 'active',
        createdOn: TODAY,
        retiredOn: null,
        retiredReason: null,
        compromisedFrom: null,
        issuer: { id: team.teamId, name: 'Physics Department', domains: ['physics.example.edu'] },
      },
    })
  })

  it('answers If-None-Match with 304', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const etag = (await h.request(`/v1/keys/${keyId}`)).headers.get('etag')!
    const again = await h.request(`/v1/keys/${keyId}`, { headers: { 'if-none-match': etag } })
    expect(again.status).toBe(304)
    expect(again.headers.get('etag')).toBe(etag)
  })

  it('returns 404 for unknown and malformed key IDs', async () => {
    const h = await createHarness()
    for (const keyId of ['0011223344556677', 'nope']) {
      const response = await h.request(`/v1/keys/${keyId}`)
      expect(response.status).toBe(404)
      expect(response.headers.get('cache-control')).toBe('public, max-age=30')
      expect(await errorCode(response)).toBe('key_not_found')
    }
  })

  it('shows a compromise straight after it is reported', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    expect(
      ((await (await h.request(`/v1/keys/${keyId}`)).json()) as { key: unknown }).key,
    ).toMatchObject({ status: 'active' })
    await h.request(`/v1/teams/${team.teamId}/keys/${keyId}/compromise`, {
      ...jsonBody({ from: TODAY - 3 }),
      token: team.tokens.owner,
    })
    const after = (await (await h.request(`/v1/keys/${keyId}`)).json()) as { key: unknown }
    expect(after.key).toMatchObject({ status: 'compromised', compromisedFrom: TODAY - 3 })
  })

  it('serves repeat lookups from the edge cache', async () => {
    const h = await createHarness()
    const team = await createTeam(h, 'Before')
    const { keyId } = await registerKey(h, team)
    await h.request(`/v1/keys/${keyId}`)
    await h.deps.stores.issuers.upsert(team.teamId, 'After', NOW)
    const cached = (await (await h.request(`/v1/keys/${keyId}`)).json()) as {
      key: { issuer: { name: string } }
    }
    expect(cached.key.issuer.name).toBe('Before')
  })
})
