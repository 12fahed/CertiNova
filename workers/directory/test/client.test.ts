import { DirectoryError, createDirectoryClient } from '@certinova/directory-client'
import {
  base64UrlDecode,
  computeDesignHash,
  verifyRevocationList,
  type Signer,
} from '@certinova/record'
import { describe, expect, it } from 'vitest'
import { fromHex, toHex } from '../src/encoding.ts'
import { TODAY, createDeviceKey, createHarness, createTeam } from './harness.ts'

// The typed client against the real app, the way the web app will use it.
async function setUp() {
  const h = await createHarness()
  const team = await createTeam(h, 'Client Team')
  let token: string | null = team.tokens.owner
  const directory = createDirectoryClient({
    baseUrl: 'https://directory.test',
    getAccessToken: async () => token,
    fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
      h.request(
        new URL(String(input)).pathname + new URL(String(input)).search,
        init,
      )) as typeof fetch,
    now: () => h.clock.now,
  })
  return { h, team, directory, signOut: () => (token = null), as: (t: string) => (token = t) }
}

async function webSigner(): Promise<Signer> {
  const device = await createDeviceKey()
  return { publicKey: device.raw, sign: device.sign }
}

describe('directory client against the Worker', () => {
  it('runs the key lifecycle', async () => {
    const { team, directory } = await setUp()
    const api = directory.team(team.teamId)
    const key = await api.keys.register(await webSigner(), 'Laptop')
    expect(key).toMatchObject({ label: 'Laptop', status: 'active' })
    expect(await api.keys.list()).toEqual([key])

    const info = await directory.lookupKey(key.keyId)
    expect(info).toMatchObject({
      status: 'active',
      createdOn: TODAY,
      issuer: { name: 'Client Team' },
    })

    expect((await api.keys.retire(key.keyId)).status).toBe('retired')
    expect((await api.keys.compromise(key.keyId, TODAY - 1)).compromisedFrom).toBe(TODAY - 1)
    await expect(api.keys.compromise(key.keyId, TODAY)).rejects.toMatchObject({
      code: 'compromise_later',
    })
  })

  it('revokes and verifies the signed list with the pinned directory key', async () => {
    const { team, directory } = await setUp()
    const api = directory.team(team.teamId)
    const key = await api.keys.register(await webSigner(), 'Laptop')
    const ids = [new Uint8Array(16).fill(2), new Uint8Array(16).fill(1)]
    expect(await api.revocations.revoke(key.keyId, ids, 'withdrawn')).toEqual({
      keyId: key.keyId,
      changed: 2,
      sequence: 1,
    })
    const pinned = base64UrlDecode((await directory.directoryKey()).publicKey)
    const bytes = await directory.revocationList(key.keyId)
    const list = verifyRevocationList(bytes!, pinned, { keyId: fromHex(key.keyId)! })
    expect(list.ok && list.value.ids.map(toHex)).toEqual(['01'.repeat(16), '02'.repeat(16)])
    expect((await api.revocations.undo(key.keyId, [ids[0]!])).changed).toBe(1)
  })

  it('publishes and reads a design by hash', async () => {
    const { team, directory } = await setUp()
    const api = directory.team(team.teamId)
    const snapshot = new TextEncoder().encode('opaque snapshot bytes')
    const design = await api.designs.publish(snapshot, { fontLicence: true })
    expect(design.hash).toBe(toHex(computeDesignHash(snapshot)))
    expect(await directory.design(design.hash)).toEqual(snapshot)
    expect(await api.designs.list()).toEqual([design])
    await api.designs.remove(design.hash)
    expect(await directory.design(design.hash)).toBeNull()
  })

  it('manages domains', async () => {
    const { h, team, directory } = await setUp()
    const api = directory.team(team.teamId)
    const domain = await api.domains.add('Example.org')
    h.dns.records.set(domain.record.name, [domain.record.value])
    expect((await api.domains.check('example.org')).status).toBe('verified')
    expect((await api.domains.list()).map((d) => d.domain)).toEqual(['example.org'])
    await api.domains.remove('example.org')
    expect(await api.domains.list()).toEqual([])
  })

  it('surfaces role and auth failures as DirectoryError', async () => {
    const { team, directory, as, signOut } = await setUp()
    as(team.tokens.viewer)
    const refused = await directory
      .team(team.teamId)
      .keys.register(await webSigner(), 'x')
      .catch((e: unknown) => e)
    expect(refused).toBeInstanceOf(DirectoryError)
    expect(refused).toMatchObject({ status: 403, code: 'forbidden' })
    signOut()
    await expect(directory.team(team.teamId).keys.list()).rejects.toMatchObject({
      code: 'missing_token',
    })
  })

  it('reports a key', async () => {
    const { team, directory } = await setUp()
    const key = await directory.team(team.teamId).keys.register(await webSigner(), 'Laptop')
    const report = await directory.report({ keyId: key.keyId, reason: 'impersonation' })
    expect(report.id).toMatch(/^[0-9a-f]{32}$/)
  })
})
