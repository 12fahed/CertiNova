import { describe, expect, it, vi } from 'vitest'
import {
  createDirectoryClient,
  DirectoryError,
  registrationMessage,
  type PublishedDesign,
  type TeamKey,
} from '@certinova/directory-client'
import {
  base64UrlDecode,
  base64UrlEncode,
  computeDesignHash,
  createRecord,
  createSeedSigner,
  deriveKeyId,
  encodeRecord,
  signRecord,
  signRevocationList,
  verifyEd25519,
  verifySignedRecord,
} from '@certinova/record'
import type { BatchRow } from '@certinova/storage'
import { testDesign } from '@/lib/generate/testing.ts'
import { workspaceAccess } from '@/lib/teams/access.ts'
import { capabilitiesFor } from '@/lib/capabilities.ts'
import { certificatesOf, revocable, revokedInBatch } from './batch-revocations.ts'
import { directoryUrlFrom, verifyOriginFrom } from './config.ts'
import { createDeviceKeyStore, memoryKeyRecords, type DeviceKey } from './device-key-store.ts'
import { defaultDeviceLabel } from './device-label.ts'
import { directoryMessage } from './directory-errors.ts'
import { ed25519Supported } from './ed25519.ts'
import { verifiableGate, type VerifiableGateInput } from './gate.ts'
import { fromHex, toHex } from './hex.ts'
import { resolveKeyState } from './key-state.ts'
import { PublishProblem, publishDesign, usesUploadedFonts } from './publish.ts'
import { countRevoked, createRevocationReader } from './revocations.ts'
import { deviceSigner } from './signer.ts'

const TEAM = '0190F000-0000-7000-8000-000000000001'
const USER = 'user-1'

async function newKey(label = 'Chrome on Linux'): Promise<DeviceKey> {
  return createDeviceKeyStore(memoryKeyRecords(), { now: () => 5 }).create(USER, TEAM, label)
}

const teamKey = (key: DeviceKey, status: TeamKey['status'] = 'active'): TeamKey => ({
  keyId: key.keyId,
  publicKey: base64UrlEncode(key.publicKey),
  label: key.label,
  status,
  createdAt: new Date(0).toISOString(),
  createdBy: USER,
  retiredAt: null,
  compromisedFrom: status === 'compromised' ? 1 : null,
})

describe('device key store', () => {
  it('makes a non-extractable Ed25519 key, keyed by user and team', async () => {
    const store = createDeviceKeyStore(memoryKeyRecords(), { now: () => 42 })
    const key = await store.create(USER, TEAM, 'Office laptop')
    expect(key.keyPair.privateKey.extractable).toBe(false)
    expect(key.keyPair.privateKey.algorithm.name).toBe('Ed25519')
    expect(key.publicKey).toHaveLength(32)
    expect(key.keyId).toBe(toHex(deriveKeyId(key.publicKey)))
    expect(key).toMatchObject({ teamId: TEAM.toLowerCase(), label: 'Office laptop', createdAt: 42 })
    await expect(crypto.subtle.exportKey('pkcs8', key.keyPair.privateKey)).rejects.toThrow()

    expect((await store.get(USER, TEAM.toLowerCase()))?.keyId).toBe(key.keyId)
    expect(await store.get('someone-else', TEAM)).toBeNull()
    expect(await store.get(USER, 'other-team')).toBeNull()
    await store.delete(USER, TEAM)
    expect(await store.get(USER, TEAM)).toBeNull()
  })

  it('replaces the earlier key on create', async () => {
    const store = createDeviceKeyStore(memoryKeyRecords())
    const first = await store.create(USER, TEAM, 'A')
    const second = await store.create(USER, TEAM, 'B')
    expect(second.keyId).not.toBe(first.keyId)
    expect((await store.get(USER, TEAM))?.keyId).toBe(second.keyId)
  })
})

describe('device signer', () => {
  it('signs records that verify with the raw public key', async () => {
    const key = await newKey()
    const signer = deviceSigner(key)
    const message = new TextEncoder().encode('hello')
    expect(verifyEd25519(await signer.sign(message), message, key.publicKey)).toBe(true)

    const record = createRecord({
      keyId: deriveKeyId(signer.publicKey),
      project: 'P',
      recipientName: 'Ada',
      hideName: false,
      fields: {},
    })
    const signed = await signRecord(record, signer)
    expect(verifySignedRecord(signed.cbor, signed.signature, key.publicKey).ok).toBe(true)
  })

  it('registers with a proof signed by the device key', async () => {
    const key = await newKey()
    const calls: { url: string; body: Record<string, unknown> }[] = []
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ key: teamKey(key) }), { status: 201 })
    }) as unknown as typeof globalThis.fetch
    const client = createDirectoryClient({
      baseUrl: 'https://directory.example',
      getAccessToken: async () => 'x'.repeat(8),
      fetch,
      now: () => 1_000,
    })
    const registered = await client.team(TEAM).keys.register(deviceSigner(key), key.label)
    expect(registered.keyId).toBe(key.keyId)
    const { url, body } = calls[0]!
    expect(url).toBe(`https://directory.example/v1/teams/${TEAM.toLowerCase()}/keys`)
    expect(body).toMatchObject({ label: key.label, issuedAt: 1_000 })
    expect(base64UrlDecode(body['publicKey'] as string)).toEqual(key.publicKey)
    const message = new TextEncoder().encode(
      registrationMessage(TEAM.toLowerCase(), body['publicKey'] as string, 1_000),
    )
    const signature = base64UrlDecode(body['signature'] as string)
    expect(verifyEd25519(signature, message, key.publicKey)).toBe(true)
  })
})

describe('ed25519Supported', () => {
  it('is true where Web Crypto makes Ed25519 keys and false otherwise', async () => {
    expect(await ed25519Supported()).toBe(true)
    const broken = {
      generateKey: async () => {
        throw new DOMException('nope', 'NotSupportedError')
      },
    } as unknown as SubtleCrypto
    expect(await ed25519Supported(broken)).toBe(false)
  })
})

describe('defaultDeviceLabel', () => {
  it('names the browser and the system', () => {
    const chrome =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
    const edge =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0'
    const safari =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
    const firefox = 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0'
    expect(defaultDeviceLabel(chrome)).toBe('Chrome on Linux')
    expect(defaultDeviceLabel(edge)).toBe('Edge on Windows')
    expect(defaultDeviceLabel(safari)).toBe('Safari on macOS')
    expect(defaultDeviceLabel(firefox)).toBe('Firefox on Android')
    expect(defaultDeviceLabel('')).toBe('Browser')
  })
})

describe('resolveKeyState', () => {
  it('combines the device key with the directory list', async () => {
    const key = await newKey()
    expect(resolveKeyState({ supported: false, local: key, remote: [] }).status).toBe('unsupported')
    expect(resolveKeyState({ supported: null, local: key, remote: [] }).status).toBe('loading')
    expect(resolveKeyState({ supported: true, local: undefined, remote: [] }).status).toBe(
      'loading',
    )
    expect(resolveKeyState({ supported: true, local: null, remote: [] }).status).toBe('none')
    expect(resolveKeyState({ supported: true, local: key, remote: 'loading' }).status).toBe(
      'loading',
    )
    expect(resolveKeyState({ supported: true, local: key, remote: 'error' }).status).toBe('unknown')
    expect(resolveKeyState({ supported: true, local: key, remote: [] }).status).toBe('unregistered')
    for (const status of ['active', 'retired', 'compromised'] as const) {
      const state = resolveKeyState({ supported: true, local: key, remote: [teamKey(key, status)] })
      expect(state.status).toBe(status)
    }
  })
})

describe('verifiableGate', () => {
  const base: VerifiableGateInput = {
    capabilities: capabilitiesFor('web', 'signed-in'),
    directory: true,
    access: workspaceAccess({ kind: 'team', role: 'owner', offline: false }),
    keyState: 'active',
  }
  const gate = (patch: Partial<VerifiableGateInput>) => verifiableGate({ ...base, ...patch })
  const blockOf = (patch: Partial<VerifiableGateInput>) => {
    const result = gate(patch)
    return result.ok ? null : result.block
  }

  it('opens only for team owners and admins with an active key on this device', () => {
    for (const role of ['owner', 'admin'] as const) {
      expect(gate({ access: workspaceAccess({ kind: 'team', role, offline: false }) })).toEqual({
        ok: true,
      })
    }
    for (const role of ['editor', 'viewer'] as const) {
      expect(blockOf({ access: workspaceAccess({ kind: 'team', role, offline: false }) })).toBe(
        'role',
      )
    }
    expect(
      blockOf({ access: workspaceAccess({ kind: 'personal', role: null, offline: false }) }),
    ).toBe('personal')
    expect(
      blockOf({ access: workspaceAccess({ kind: 'team', role: 'owner', offline: true }) }),
    ).toBe('offline')
  })

  it('needs the web app, accounts, the directory and sign-in first', () => {
    // ADR 018: the Issue screen says desktop certificates cannot be verified.
    expect(blockOf({ capabilities: capabilitiesFor('desktop', 'signed-in') })).toBe('desktop')
    expect(blockOf({ capabilities: capabilitiesFor('web', 'signed-in', false) })).toBe(
      'no-accounts',
    )
    expect(blockOf({ directory: false })).toBe('no-directory')
    expect(blockOf({ capabilities: capabilitiesFor('web', 'signed-in', true, false) })).toBe(
      'no-directory',
    )
    expect(blockOf({ capabilities: capabilitiesFor('web', 'signed-out') })).toBe('signed-out')
  })

  it('names the key problem', () => {
    expect(blockOf({ keyState: 'none' })).toBe('no-key')
    expect(blockOf({ keyState: 'unregistered' })).toBe('unregistered')
    expect(blockOf({ keyState: 'retired' })).toBe('retired')
    expect(blockOf({ keyState: 'compromised' })).toBe('compromised')
    expect(blockOf({ keyState: 'unsupported' })).toBe('unsupported')
    expect(blockOf({ keyState: 'loading' })).toBe('loading')
    expect(blockOf({ keyState: 'unknown' })).toBe('unknown')
  })

  it('gives team owners and admins signing rights in access, never personal workspaces', () => {
    expect(workspaceAccess({ kind: 'personal', role: null, offline: false }).canSign).toBe(false)
    expect(workspaceAccess({ kind: 'team', role: 'admin', offline: false }).canSign).toBe(true)
    expect(workspaceAccess({ kind: 'team', role: 'editor', offline: false }).canSign).toBe(false)
    expect(workspaceAccess({ kind: 'team', role: 'owner', offline: true }).canSign).toBe(false)
  })
})

describe('directoryMessage', () => {
  it('maps codes to sentences, with the wait for check_too_soon', () => {
    expect(directoryMessage(new DirectoryError(429, 'check_too_soon', 'x', 12))).toBe(
      'Checked a moment ago. Try again in 12 seconds.',
    )
    expect(directoryMessage(new DirectoryError(409, 'design_limit', 'x'))).toMatch(/25 designs/)
    expect(directoryMessage(new DirectoryError(0, 'network_error', 'x'))).toMatch(/Can’t reach/)
    expect(directoryMessage(new DirectoryError(418, 'teapot', 'x'))).toBe(
      'Something went wrong. Please try again.',
    )
    expect(directoryMessage(new Error('x'))).toBe('Something went wrong. Please try again.')
  })
})

describe('config', () => {
  it('reads the directory URL and the verify origin', () => {
    expect(directoryUrlFrom({})).toBeNull()
    expect(directoryUrlFrom({ VITE_DIRECTORY_URL: ' ' })).toBeNull()
    expect(directoryUrlFrom({ VITE_DIRECTORY_URL: 'ftp://x' })).toBeNull()
    expect(directoryUrlFrom({ VITE_DIRECTORY_URL: 'http://localhost:8787' })).toBe(
      'http://localhost:8787',
    )
    expect(verifyOriginFrom({})).toBe('https://certinova.pages.dev')
    expect(verifyOriginFrom({ VITE_VERIFY_ORIGIN: 'https://verify.example/path' })).toBe(
      'https://verify.example',
    )
    expect(verifyOriginFrom({ VITE_VERIFY_ORIGIN: 'not a url' })).toBe(
      'https://certinova.pages.dev',
    )
  })
})

describe('revocation lists', () => {
  const directorySigner = createSeedSigner(new Uint8Array(32).fill(3))
  const issuerKeyId = new Uint8Array(8).fill(9)
  const ids = [new Uint8Array(16).fill(1), new Uint8Array(16).fill(2), new Uint8Array(16).fill(3)]

  async function directory(revoked: Uint8Array[], signer = directorySigner) {
    const list = await signRevocationList(
      { keyId: issuerKeyId, sequence: 1, issuedAt: 1, ids: revoked },
      signer,
    )
    return {
      directoryKey: vi.fn(async () => ({
        algorithm: 'Ed25519' as const,
        keyId: toHex(deriveKeyId(directorySigner.publicKey)),
        publicKey: base64UrlEncode(directorySigner.publicKey),
      })),
      revocationList: vi.fn(async () => list),
    }
  }

  it('checks the list against the pinned key and counts a batch', async () => {
    const client = await directory([ids[1]!])
    const reader = createRevocationReader(client)
    const list = await reader.list(toHex(issuerKeyId))
    expect(countRevoked(list, ids)).toBe(1)
    expect(countRevoked(null, ids)).toBe(0)
    await reader.list(toHex(issuerKeyId))
    expect(client.revocationList).toHaveBeenCalledTimes(1)
    reader.invalidate(toHex(issuerKeyId))
    await reader.list(toHex(issuerKeyId))
    expect(client.revocationList).toHaveBeenCalledTimes(2)
    expect(client.directoryKey).toHaveBeenCalledTimes(1)
  })

  it('refuses a list signed by another key', async () => {
    const client = await directory([ids[0]!], createSeedSigner(new Uint8Array(32).fill(4)))
    await expect(createRevocationReader(client).list(toHex(issuerKeyId))).rejects.toThrow(
      /pinned directory key/,
    )
  })

  it('counts the records of a stored batch', async () => {
    const signer = createSeedSigner(new Uint8Array(32).fill(6))
    const keyId = deriveKeyId(signer.publicKey)
    const rows: BatchRow[] = ids.map((id, position) => ({
      id: `r${position}`,
      batchId: 'b',
      position,
      values: { '@name': `Person ${position}` },
      record: encodeRecord({
        version: 1,
        id,
        keyId,
        issuedOn: 20_000,
        recipient: { kind: 'name', name: `Person ${position}` },
        project: 'P',
        fields: {},
        sample: false,
      }),
      signature: new Uint8Array(64),
    }))
    expect(certificatesOf(rows).map((c) => c.name)).toEqual(['Person 0', 'Person 1', 'Person 2'])

    const client = await directory([ids[0]!, ids[2]!])
    const batch = {
      id: 'batch-count',
      projectId: 'p',
      designId: null,
      designVersionId: null,
      recipientListId: null,
      keyId: toHex(issuerKeyId),
      kind: 'verifiable' as const,
      status: 'issued' as const,
      rowCount: 3,
      options: null,
      createdAt: 0,
      updatedAt: 0,
      purgedAt: null,
    }
    expect(revocable(batch)).toBe(true)
    expect(revocable({ ...batch, keyId: null })).toBe(false)
    expect(revocable({ ...batch, kind: 'plain' })).toBe(false)
    const batches = { rows: vi.fn(async () => rows) }
    expect(await revokedInBatch(createRevocationReader(client), batches, batch)).toBe(2)
  })
})

describe('publishDesign', () => {
  const FONT = 'e'.repeat(64)
  const designs = (answer?: (bytes: Uint8Array) => PublishedDesign) => ({
    publish: vi.fn(
      answer
        ? async (bytes: Uint8Array) => answer(bytes)
        : async (bytes: Uint8Array) => ({
            hash: toHex(computeDesignHash(bytes)),
            size: bytes.length,
            createdAt: '',
            createdBy: '',
          }),
    ),
  })
  const withFont = () => {
    const design = testDesign()
    return {
      ...design,
      elements: design.elements.map((element) =>
        element.type === 'text'
          ? {
              ...element,
              style: { ...element.style, font: { ...element.style.font, family: `asset:${FONT}` } },
            }
          : element,
      ),
    }
  }

  it('returns the local hash after the directory answers the same one', async () => {
    const target = designs()
    const hash = await publishDesign({
      design: testDesign(),
      read: async () => undefined,
      fontsShared: false,
      designs: target,
    })
    expect(hash).toHaveLength(16)
    const [bytes, options] = target.publish.mock.calls[0]! as unknown as [Uint8Array, object]
    expect(toHex(computeDesignHash(bytes))).toBe(toHex(hash))
    expect(options).toEqual({ fontLicence: true })
  })

  it('needs the font tick for uploaded fonts', async () => {
    const design = withFont()
    expect(usesUploadedFonts(design)).toBe(true)
    expect(usesUploadedFonts(testDesign())).toBe(false)
    const target = designs()
    await expect(
      publishDesign({ design, read: async () => undefined, fontsShared: false, designs: target }),
    ).rejects.toMatchObject({ code: 'fonts_not_confirmed', withoutImage: false })
    expect(target.publish).not.toHaveBeenCalled()
  })

  it('stops before sending more than 10 MiB, and maps the limits', async () => {
    const big = new Uint8Array(10 * 1024 * 1024 + 1)
    const sha = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', big)))
    const design = withFont()
    const huge = {
      ...design,
      elements: design.elements.map((element) =>
        element.type === 'text'
          ? {
              ...element,
              style: { ...element.style, font: { ...element.style.font, family: `asset:${sha}` } },
            }
          : element,
      ),
    }
    const target = designs()
    await expect(
      publishDesign({
        design: huge,
        read: async () => ({ bytes: big, mime: 'font/ttf' }),
        fontsShared: true,
        designs: target,
      }),
    ).rejects.toMatchObject({ code: 'too_large', withoutImage: true })
    expect(target.publish).not.toHaveBeenCalled()

    for (const [code, mapped] of [
      ['design_limit', 'limit'],
      ['design_too_large', 'too_large'],
      ['storage_unavailable', 'directory'],
    ] as const) {
      const failing = designs(() => {
        throw new DirectoryError(409, code, code)
      })
      const error = await publishDesign({
        design: testDesign(),
        read: async () => undefined,
        fontsShared: false,
        designs: failing,
      }).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(PublishProblem)
      expect(error).toMatchObject({ code: mapped, withoutImage: true })
    }
  })

  it('refuses a different hash and a missing asset', async () => {
    await expect(
      publishDesign({
        design: testDesign(),
        read: async () => undefined,
        fontsShared: false,
        designs: designs(() => ({ hash: '0'.repeat(32), size: 1, createdAt: '', createdBy: '' })),
      }),
    ).rejects.toMatchObject({ code: 'hash_mismatch' })
    await expect(
      publishDesign({
        design: withFont(),
        read: async () => undefined,
        fontsShared: true,
        designs: designs(),
      }),
    ).rejects.toMatchObject({ code: 'asset_missing' })
  })
})

describe('hex', () => {
  it('round-trips', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10')
    expect(() => fromHex('0F')).toThrow()
  })
})
