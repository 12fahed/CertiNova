import { computeDesignHash } from '@certinova/record'
import { describe, expect, it } from 'vitest'
import { toHex } from '../src/encoding.ts'
import { LIMITS } from '../src/limits.ts'
import { S3ObjectStore } from '../src/storage/object-store.ts'
import { createHarness, createTeam, errorCode, type Harness } from './harness.ts'

type Team = Awaited<ReturnType<typeof createTeam>>

const snapshot = (label: string): Uint8Array => new TextEncoder().encode(`snapshot:${label}`)
const hashOf = (bytes: Uint8Array): string => toHex(computeDesignHash(bytes))

async function upload(
  h: Harness,
  team: Team,
  bytes: Uint8Array,
  options: { query?: string; headers?: Record<string, string>; token?: string } = {},
) {
  return h.request(`/v1/teams/${team.teamId}/designs${options.query ?? '?fontLicence=true'}`, {
    method: 'POST',
    body: bytes,
    headers: { 'content-type': 'application/octet-stream', ...options.headers },
    token: options.token ?? team.tokens.owner,
  })
}

describe('published designs', () => {
  it('stores the bytes by hash and serves them publicly with an immutable cache', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const bytes = snapshot('a')
    const response = await upload(h, team, bytes)
    expect(response.status).toBe(201)
    const { design } = (await response.json()) as { design: { hash: string; size: number } }
    expect(design).toMatchObject({ hash: hashOf(bytes), size: bytes.length })

    const read = await h.request(`/v1/designs/${design.hash}`)
    expect(read.status).toBe(200)
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(bytes)
    expect(read.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(read.headers.get('etag')).toBe(`"${design.hash}"`)
    expect(read.headers.get('x-content-type-options')).toBe('nosniff')
    expect(read.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('returns the same entry when the same bytes are published again', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    expect((await upload(h, team, snapshot('a'))).status).toBe(201)
    expect((await upload(h, team, snapshot('a'))).status).toBe(200)
    const list = await h.request(`/v1/teams/${team.teamId}/designs`, { token: team.tokens.viewer })
    expect(((await list.json()) as { designs: unknown[] }).designs).toHaveLength(1)
  })

  it('accepts the font licence confirmation as a header too, and refuses without it', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const missing = await upload(h, team, snapshot('a'), { query: '' })
    expect(missing.status).toBe(400)
    expect(await errorCode(missing)).toBe('font_licence_required')
    const no = await upload(h, team, snapshot('a'), { query: '?fontLicence=false' })
    expect(await errorCode(no)).toBe('font_licence_required')
    const header = await upload(h, team, snapshot('a'), {
      query: '',
      headers: { 'x-certinova-font-licence': 'true' },
    })
    expect(header.status).toBe(201)
  })

  it('refuses other content types, empty bodies and oversized snapshots', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const json = await upload(h, team, snapshot('a'), { headers: { 'content-type': 'text/html' } })
    expect(json.status).toBe(415)
    expect(await errorCode(json)).toBe('unsupported_media_type')
    const empty = await upload(h, team, new Uint8Array(0))
    expect(await errorCode(empty)).toBe('invalid_body')
    const big = await upload(h, team, new Uint8Array(LIMITS.designBytes + 1))
    expect(big.status).toBe(413)
    expect(await errorCode(big)).toBe('design_too_large')
    expect(h.objects.objects.size).toBe(0)
  })

  it('refuses editors and viewers', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (const role of ['editor', 'viewer'] as const) {
      const response = await upload(h, team, snapshot(role), { token: team.tokens[role] })
      expect(response.status).toBe(403)
    }
  })

  it('caps published designs per team', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    for (let i = 0; i < LIMITS.designsPerTeam; i++) {
      expect((await upload(h, team, snapshot(String(i)))).status).toBe(201)
    }
    const full = await upload(h, team, snapshot('one more'))
    expect(full.status).toBe(409)
    expect(await errorCode(full)).toBe('design_limit')
    expect(h.objects.objects.size).toBe(LIMITS.designsPerTeam)
  })

  it('deletes a design and its object when no other team publishes it', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const other = await createTeam(h)
    const bytes = snapshot('shared')
    const hash = hashOf(bytes)
    await upload(h, team, bytes)
    await upload(h, other, bytes)
    expect(h.objects.objects.size).toBe(1)

    const path = `/v1/teams/${team.teamId}/designs/${hash}`
    expect((await h.request(path, { method: 'DELETE', token: team.tokens.owner })).status).toBe(204)
    expect(h.objects.objects.size).toBe(1)
    expect((await h.request(`/v1/designs/${hash}`)).status).toBe(200)

    await h.request(`/v1/teams/${other.teamId}/designs/${hash}`, {
      method: 'DELETE',
      token: other.tokens.owner,
    })
    expect(h.objects.objects.size).toBe(0)
    const gone = await h.request(`/v1/designs/${hash}`)
    expect(gone.status).toBe(404)
    expect(await errorCode(gone)).toBe('design_not_found')
    const again = await h.request(path, { method: 'DELETE', token: team.tokens.owner })
    expect(again.status).toBe(404)
  })

  it('serves repeat reads from the edge cache', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const bytes = snapshot('cached')
    await upload(h, team, bytes)
    await h.request(`/v1/designs/${hashOf(bytes)}`)
    h.objects.objects.clear()
    const cached = await h.request(`/v1/designs/${hashOf(bytes)}`)
    expect(new Uint8Array(await cached.arrayBuffer())).toEqual(bytes)
  })

  it('returns 404 for unknown or malformed hashes', async () => {
    const h = await createHarness()
    expect((await h.request(`/v1/designs/${'0'.repeat(32)}`)).status).toBe(404)
    expect((await h.request('/v1/designs/not-a-hash')).status).toBe(404)
  })
})

describe('S3 object store', () => {
  it('signs path-style requests', async () => {
    const seen: Request[] = []
    const store = new S3ObjectStore({
      endpoint: 'https://storage.test/s3/',
      region: 'local',
      bucket: 'design-snapshots',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      fetch: (async (input: RequestInfo | URL) => {
        const request = input as Request
        seen.push(request)
        if (request.method === 'GET') return new Response(new Uint8Array([1, 2, 3]))
        return new Response(null, { status: request.method === 'DELETE' ? 204 : 200 })
      }) as typeof fetch,
    })
    await store.put('v1/abc', new Uint8Array([1, 2, 3]), 'application/octet-stream')
    expect(await store.get('v1/abc')).toEqual(new Uint8Array([1, 2, 3]))
    await store.delete('v1/abc')
    expect(seen.map((r) => [r.method, r.url])).toEqual([
      ['PUT', 'https://storage.test/s3/design-snapshots/v1/abc'],
      ['GET', 'https://storage.test/s3/design-snapshots/v1/abc'],
      ['DELETE', 'https://storage.test/s3/design-snapshots/v1/abc'],
    ])
    expect(seen[0]!.headers.get('authorization')).toMatch(
      /^AWS4-HMAC-SHA256 Credential=test-access-key\/\d{8}\/local\/s3\/aws4_request/,
    )
  })

  it('maps missing objects to null and outages to errors', async () => {
    const make = (status: number) =>
      new S3ObjectStore({
        endpoint: 'https://storage.test/s3',
        region: 'local',
        bucket: 'b',
        accessKeyId: 'k',
        secretAccessKey: 's',
        fetch: (async () => new Response(null, { status })) as typeof fetch,
      })
    expect(await make(404).get('x')).toBeNull()
    await expect(make(500).get('x')).rejects.toThrow('get failed with 500')
    await expect(make(500).put('x', new Uint8Array(1), 'a/b')).rejects.toThrow('put failed')
  })

  it('maps storage outages to 502 on upload', async () => {
    const h = await createHarness()
    const team = await createTeam(h)
    const broken = new S3ObjectStore({
      endpoint: 'https://storage.test/s3',
      region: 'local',
      bucket: 'b',
      accessKeyId: 'k',
      secretAccessKey: 's',
      fetch: (async () => new Response(null, { status: 503 })) as typeof fetch,
    })
    Object.assign(h.deps, { objects: broken })
    const response = await upload(h, team, snapshot('x'))
    expect(response.status).toBe(502)
    expect(await errorCode(response)).toBe('storage_unavailable')
  })
})
