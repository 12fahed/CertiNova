import { base64UrlDecode, createSeedSigner, verifyEd25519 } from '@certinova/record'
import { describe, expect, it } from 'vitest'
import { DirectoryError, createDirectoryClient } from './client.ts'
import { registrationMessage } from './contract.ts'

const TEAM = '0190A000-0000-7000-8000-0000000000AA'
const team = TEAM.toLowerCase()

function fakeFetch(respond: (request: Request) => Response | Promise<Response>) {
  const seen: Request[] = []
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    seen.push(request.clone())
    return respond(request)
  }) as typeof fetch
  return { seen, impl }
}

function client(respond: (request: Request) => Response | Promise<Response>, token = 'tok') {
  const fake = fakeFetch(respond)
  return {
    seen: fake.seen,
    directory: createDirectoryClient({
      baseUrl: 'https://directory.test/',
      getAccessToken: async () => token || null,
      fetch: fake.impl,
      now: () => 1_798_000_000_000,
    }),
  }
}

describe('directory client', () => {
  it('signs the registration proof with the given signer', async () => {
    const signer = createSeedSigner(new Uint8Array(32).fill(7))
    const { seen, directory } = client(async (request) =>
      Response.json({ key: { keyId: 'k', ...(await request.json()) } }, { status: 201 }),
    )
    await directory.team(TEAM).keys.register(signer, 'Laptop')
    const request = seen[0]!
    expect(request.url).toBe(`https://directory.test/v1/teams/${team}/keys`)
    expect(request.headers.get('authorization')).toBe('Bearer tok')
    const body = (await request.json()) as Record<string, string | number>
    expect(body['issuedAt']).toBe(1_798_000_000_000)
    expect(body['label']).toBe('Laptop')
    const message = new TextEncoder().encode(
      registrationMessage(team, body['publicKey'] as string, 1_798_000_000_000),
    )
    expect(
      verifyEd25519(base64UrlDecode(body['signature'] as string), message, signer.publicKey),
    ).toBe(true)
  })

  it('refuses team calls when signed out', async () => {
    const { seen, directory } = client(() => Response.json({}), '')
    await expect(directory.team(TEAM).keys.list()).rejects.toMatchObject({
      code: 'missing_token',
      status: 401,
    })
    expect(seen).toHaveLength(0)
  })

  it('turns error bodies into DirectoryError with the stable code', async () => {
    const { directory } = client(() =>
      Response.json(
        { error: { code: 'check_too_soon', message: 'check again in 20 seconds' } },
        { status: 429, headers: { 'retry-after': '20' } },
      ),
    )
    const error = await directory
      .team(TEAM)
      .domains.check('example.com')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(DirectoryError)
    expect(error).toMatchObject({ status: 429, code: 'check_too_soon', retryAfter: 20 })
  })

  it('reports network failures and odd answers', async () => {
    const down = createDirectoryClient({
      baseUrl: 'https://directory.test',
      fetch: (async () => {
        throw new TypeError('offline')
      }) as typeof fetch,
    })
    await expect(down.directoryKey()).rejects.toMatchObject({ code: 'network_error', status: 0 })
    const { directory } = client(() => new Response('<html>', { status: 502 }))
    await expect(directory.directoryKey()).rejects.toMatchObject({ code: 'http_error' })
  })

  it('returns null for unknown keys, lists and designs', async () => {
    const { directory } = client(() =>
      Response.json({ error: { code: 'key_not_found', message: '' } }, { status: 404 }),
    )
    expect(await directory.lookupKey('0011223344556677')).toBeNull()
    expect(await directory.revocationList('0011223344556677')).toBeNull()
    expect(await directory.design('00')).toBeNull()
  })

  it('revalidates key lookups and revocation lists but not designs', async () => {
    const { seen, directory } = client((request) =>
      request.url.endsWith('/revocations') || request.url.includes('/designs/')
        ? new Response(new Uint8Array([1, 2]))
        : Response.json({ key: { keyId: '0011223344556677' } }),
    )
    expect(await directory.lookupKey('0011223344556677')).toEqual({ keyId: '0011223344556677' })
    expect(await directory.revocationList('0011223344556677')).toEqual(new Uint8Array([1, 2]))
    expect(await directory.design('ab'.repeat(16))).toEqual(new Uint8Array([1, 2]))
    expect(seen.map((request) => [new URL(request.url).pathname, request.cache])).toEqual([
      ['/v1/keys/0011223344556677', 'no-cache'],
      ['/v1/keys/0011223344556677/revocations', 'no-cache'],
      [`/v1/designs/${'ab'.repeat(16)}`, 'default'],
    ])
    expect(seen.every((request) => request.headers.get('authorization') === null)).toBe(true)
  })

  it('sends revocations in batches of 5,000', async () => {
    let sequence = 0
    const { seen, directory } = client(async (request) => {
      const body = (await request.json()) as { ids: string[] }
      return Response.json({ keyId: 'k', changed: body.ids.length, sequence: ++sequence })
    })
    const ids = Array.from({ length: 12_000 }, () => new Uint8Array(16))
    const result = await directory.team(TEAM).revocations.revoke('k', ids, 'superseded')
    expect(result).toEqual({ keyId: 'k', changed: 12_000, sequence: 3 })
    expect(seen).toHaveLength(3)
    const last = (await seen[2]!.json()) as { ids: string[]; reason: string }
    expect(last.ids).toHaveLength(2_000)
    expect(last.reason).toBe('superseded')
  })

  it('uploads snapshots as octet-stream with the font licence flag', async () => {
    const { seen, directory } = client(() =>
      Response.json({ design: { hash: 'h', size: 3 } }, { status: 201 }),
    )
    await directory.team(TEAM).designs.publish(new Uint8Array([1, 2, 3]), { fontLicence: true })
    expect(seen[0]!.url).toBe(`https://directory.test/v1/teams/${team}/designs?fontLicence=true`)
    expect(seen[0]!.headers.get('content-type')).toBe('application/octet-stream')
    expect(new Uint8Array(await seen[0]!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('sends reports without a token', async () => {
    const { seen, directory } = client(() =>
      Response.json({ report: { id: 'r' } }, { status: 201 }),
    )
    expect(await directory.report({ keyId: 'k', reason: 'spam' })).toEqual({ id: 'r' })
    expect(seen[0]!.headers.get('authorization')).toBeNull()
    await directory.report({ keyId: 'k', reason: 'other', message: 'Looks fake' })
    expect(seen[1]!.method).toBe('POST')
    expect(new URL(seen[1]!.url).pathname).toBe('/v1/reports')
    expect(await seen[1]!.json()).toEqual({ keyId: 'k', reason: 'other', message: 'Looks fake' })
  })

  it('keeps the retry delay of rate-limited reports', async () => {
    const { directory } = client(() =>
      Response.json(
        { error: { code: 'rate_limited', message: 'slow down' } },
        { status: 429, headers: { 'retry-after': '42' } },
      ),
    )
    await expect(directory.report({ keyId: 'k', reason: 'spam' })).rejects.toMatchObject({
      status: 429,
      code: 'rate_limited',
      retryAfter: 42,
    })
  })
})
