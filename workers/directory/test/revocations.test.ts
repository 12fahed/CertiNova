import { base64UrlDecode, base64UrlEncode, verifyRevocationList } from '@certinova/record'
import { describe, expect, it } from 'vitest'
import { fromHex, toHex } from '../src/encoding.ts'
import { LIMITS } from '../src/limits.ts'
import {
  NOW,
  createHarness,
  createTeam,
  errorCode,
  jsonBody,
  registerKey,
  type Harness,
} from './harness.ts'

type Team = Awaited<ReturnType<typeof createTeam>>

const certId = (n: number): string => {
  const bytes = new Uint8Array(16)
  new DataView(bytes.buffer).setUint32(12, n)
  return base64UrlEncode(bytes)
}

async function revoke(h: Harness, team: Team, body: object, path = 'revocations') {
  return h.request(`/v1/teams/${team.teamId}/${path}`, {
    ...jsonBody(body),
    token: team.tokens.admin,
  })
}

async function directoryKey(h: Harness): Promise<Uint8Array> {
  const { publicKey } = (await (await h.request('/v1/directory-key')).json()) as {
    publicKey: string
  }
  return base64UrlDecode(publicKey)
}

async function fetchList(h: Harness, keyId: string, pinned: Uint8Array) {
  const response = await h.request(`/v1/keys/${keyId}/revocations`)
  expect(response.status).toBe(200)
  const result = verifyRevocationList(new Uint8Array(await response.arrayBuffer()), pinned, {
    keyId: fromHex(keyId)!,
  })
  if (!result.ok) throw new Error(result.code)
  return { list: result.value, response }
}

describe('revocations', () => {
  it('publishes the directory key', async () => {
    const h = await createHarness()
    const response = await h.request('/v1/directory-key')
    expect(response.headers.get('cache-control')).toContain('max-age=3600')
    expect(await response.json()).toEqual({
      algorithm: 'Ed25519',
      keyId: h.deps.directoryKey.keyId,
      publicKey: h.deps.directoryKey.publicKey,
    })
  })

  it('revokes, signs the list and lets the record package verify it', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const pinned = await directoryKey(h)

    const empty = await fetchList(h, keyId, pinned)
    expect(empty.list.ids).toEqual([])
    expect(empty.list.sequence).toBe(0)
    expect(empty.response.headers.get('etag')).toBe(`"${keyId}.0"`)

    h.clock.now = NOW + 10_000
    const response = await revoke(h, team, {
      keyId,
      ids: [certId(3), certId(1), certId(3)],
      reason: 'issued_in_error',
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ keyId, changed: 2, sequence: 1 })

    const { list, response: listResponse } = await fetchList(h, keyId, pinned)
    expect(list.ids.map(toHex)).toEqual(
      [certId(1), certId(3)].map((id) => toHex(base64UrlDecode(id))),
    )
    expect(list.sequence).toBe(1)
    expect(list.issuedAt).toBe(Math.floor((NOW + 10_000) / 1000))
    expect(list.has(base64UrlDecode(certId(3)))).toBe(true)
    expect(list.has(base64UrlDecode(certId(2)))).toBe(false)
    expect(listResponse.headers.get('content-type')).toBe('application/cbor')
    expect(listResponse.headers.get('x-revocation-sequence')).toBe('1')
    expect(listResponse.headers.get('cache-control')).toBe(
      'public, max-age=60, stale-while-revalidate=60',
    )
  })

  it('is idempotent: repeats change nothing and keep the sequence', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    await revoke(h, team, { keyId, ids: [certId(1)] })
    const repeat = await revoke(h, team, { keyId, ids: [certId(1)] })
    expect(await repeat.json()).toEqual({ keyId, changed: 0, sequence: 1 })
    const more = await revoke(h, team, { keyId, ids: [certId(1), certId(2)] })
    expect(await more.json()).toEqual({ keyId, changed: 1, sequence: 2 })
  })

  it('undoes revocations', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    await revoke(h, team, { keyId, ids: [certId(1), certId(2)] })
    const undo = await revoke(h, team, { keyId, ids: [certId(1), certId(9)] }, 'revocations/undo')
    expect(await undo.json()).toEqual({ keyId, changed: 1, sequence: 2 })
    const nothing = await revoke(h, team, { keyId, ids: [certId(9)] }, 'revocations/undo')
    expect(await nothing.json()).toEqual({ keyId, changed: 0, sequence: 2 })
    const { list } = await fetchList(h, keyId, await directoryKey(h))
    expect(list.ids.map((id) => base64UrlEncode(id))).toEqual([certId(2)])
  })

  it('refreshes the cached list after a change', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const pinned = await directoryKey(h)
    await fetchList(h, keyId, pinned)
    await revoke(h, team, { keyId, ids: [certId(5)] })
    expect((await fetchList(h, keyId, pinned)).list.ids).toHaveLength(1)
  })

  it('answers If-None-Match with 304', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const response = await h.request(`/v1/keys/${keyId}/revocations`, {
      headers: { 'if-none-match': `"${keyId}.0"` },
    })
    expect(response.status).toBe(304)
  })

  it('only accepts keys of the caller’s team', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const other = await createTeam(h)
    const { keyId } = await registerKey(h, other)
    const response = await revoke(h, team, { keyId, ids: [certId(1)] })
    expect(response.status).toBe(404)
    expect(await errorCode(response)).toBe('key_not_found')
  })

  it('refuses editors and viewers', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    for (const role of ['editor', 'viewer'] as const) {
      const response = await h.request(`/v1/teams/${team.teamId}/revocations`, {
        ...jsonBody({ keyId, ids: [certId(1)] }),
        token: team.tokens[role],
      })
      expect(response.status).toBe(403)
    }
  })

  it('validates IDs, reasons and the batch size', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const tooMany = Array.from({ length: LIMITS.revocationsPerCall + 1 }, (_, i) => certId(i))
    for (const body of [
      { keyId, ids: [] },
      { keyId, ids: tooMany },
      { keyId, ids: ['short'] },
      { keyId, ids: [base64UrlEncode(new Uint8Array(8))] },
      { keyId, ids: [42] },
      { keyId, ids: [certId(1)], reason: 'because I said so' },
    ]) {
      const response = await revoke(h, team, body)
      expect(response.status).toBe(400)
      expect(await errorCode(response)).toBe('invalid_body')
    }
  })

  it('accepts the full batch of 5,000 in one call', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const { keyId } = await registerKey(h, team)
    const ids = Array.from({ length: LIMITS.revocationsPerCall }, (_, i) => certId(i))
    const response = await revoke(h, team, { keyId, ids })
    expect(await response.json()).toEqual({ keyId, changed: 5000, sequence: 1 })
    const { list } = await fetchList(h, keyId, await directoryKey(h))
    expect(list.ids).toHaveLength(5000)
  })

  it('returns 404 for the list of an unknown key', async () => {
    const h = await createHarness()
    expect((await h.request('/v1/keys/0011223344556677/revocations')).status).toBe(404)
  })
})
