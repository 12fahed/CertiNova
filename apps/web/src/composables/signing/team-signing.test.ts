import { describe, expect, it, vi } from 'vitest'
import { computed, effectScope, nextTick, ref, shallowRef } from 'vue'
import {
  DirectoryError,
  type DirectoryClient,
  type TeamApi,
  type TeamDomain,
  type TeamKey,
} from '@certinova/directory-client'
import { base64UrlEncode, deriveKeyId, verifyEd25519 } from '@certinova/record'
import type { TeamRole, Workspace } from '@certinova/storage'
import { flushPromises } from '@vue/test-utils'
import { capabilitiesFor } from '@/lib/capabilities.ts'
import { createDeviceKeyStore, memoryKeyRecords } from '@/lib/signing/device-key-store.ts'
import { toHex } from '@/lib/signing/hex.ts'
import { workspaceAccess } from '@/lib/teams/access.ts'
import { createTeamSigning } from './team-signing.ts'
import type { SigningServices } from './useSigningServices.ts'

const TEAM = '0190f000-0000-7000-8000-000000000001'

/** A directory team API in memory: keys register with their proof checked. */
function fakeTeamApi() {
  const keys: TeamKey[] = []
  const domains: TeamDomain[] = [
    {
      domain: 'riverside.edu',
      status: 'verified',
      record: { type: 'TXT', name: '_certinova.riverside.edu', value: 'certinova-verify=x' },
      createdAt: '',
      verifiedAt: '',
      lastCheckedAt: '',
    },
  ]
  const api = {
    keys: {
      list: vi.fn(async () => [...keys]),
      register: vi.fn(async (signer, label: string) => {
        const message = new TextEncoder().encode('proof')
        if (!verifyEd25519(await signer.sign(message), message, signer.publicKey)) {
          throw new DirectoryError(400, 'proof_invalid', 'bad')
        }
        const keyId = toHex(deriveKeyId(signer.publicKey))
        const key: TeamKey = {
          keyId,
          publicKey: base64UrlEncode(signer.publicKey),
          label,
          status: 'active',
          createdAt: new Date(0).toISOString(),
          createdBy: 'alice',
          retiredAt: null,
          compromisedFrom: null,
        }
        keys.push(key)
        return key
      }),
      retire: vi.fn(async (keyId: string) => {
        const key = keys.find((k) => k.keyId === keyId)!
        key.status = 'retired'
        return { ...key }
      }),
      compromise: vi.fn(async (keyId: string, from: number) => {
        const key = keys.find((k) => k.keyId === keyId)!
        key.status = 'compromised'
        key.compromisedFrom = from
        return { ...key }
      }),
    },
    domains: { list: vi.fn(async () => [...domains]) },
  }
  return { api: api as unknown as TeamApi, keys, raw: api }
}

function setup(options: { role?: TeamRole; supported?: boolean; directory?: boolean } = {}) {
  const fake = fakeTeamApi()
  const role = ref<TeamRole>(options.role ?? 'owner')
  const workspace = shallowRef<Workspace | null>({
    id: TEAM,
    name: 'Riverside Institute',
    kind: 'team',
    role: role.value,
    createdAt: 0,
    updatedAt: 0,
  } as Workspace)
  const services: SigningServices = {
    directory:
      options.directory === false
        ? null
        : ({ team: vi.fn(() => fake.api) } as unknown as DirectoryClient),
    revocations: null,
    keyStore: createDeviceKeyStore(memoryKeyRecords()),
    ed25519: async () => options.supported ?? true,
  }
  const scope = effectScope()
  const signing = scope.run(() =>
    createTeamSigning({
      team: {
        team: computed(() => workspace.value),
        access: computed(() => workspaceAccess({ kind: 'team', role: role.value, offline: false })),
        userId: computed(() => 'alice'),
      },
      capabilities: computed(() => capabilitiesFor('web', 'signed-in')),
      services,
    }),
  )!
  return { signing, fake, role, workspace, services, stop: () => scope.stop() }
}

describe('team signing', () => {
  it('sets up a key on this device, registers it, and provides the issuer key', async () => {
    const { signing, fake } = setup()
    await flushPromises()
    expect(signing.state.value.status).toBe('none')
    expect(signing.gate.value).toEqual({ ok: false, block: 'no-key' })
    expect(signing.issuer.value).toBeNull()

    await signing.setUp('  Chrome on Linux  ')
    expect(fake.raw.keys.register).toHaveBeenCalledTimes(1)
    expect(signing.state.value.status).toBe('active')
    expect(signing.gate.value).toEqual({ ok: true })
    const issuer = signing.issuer.value!
    expect(issuer.keyId).toBe(fake.keys[0]!.keyId)
    expect(issuer.keyId).toMatch(/^[0-9a-f]{16}$/)
    expect(issuer.signedBy).toEqual({ name: 'Riverside Institute', domain: 'riverside.edu' })
    expect(fake.keys[0]!.label).toBe('Chrome on Linux')
    const signer = await issuer.provider.signer()
    const message = new Uint8Array([1, 2, 3])
    expect(verifyEd25519(await signer.sign(message), message, signer.publicKey)).toBe(true)
  })

  it('keeps an unregistered key and registers it on retry', async () => {
    const { signing, fake } = setup()
    await flushPromises()
    fake.raw.keys.register.mockRejectedValueOnce(new DirectoryError(0, 'network_error', 'x'))
    await expect(signing.setUp('Laptop')).rejects.toThrow()
    expect(signing.state.value.status).toBe('unregistered')
    const keyId = signing.local.value!.keyId
    await signing.setUp('Laptop')
    expect(signing.state.value.status).toBe('active')
    expect(signing.local.value!.keyId).toBe(keyId)
  })

  it('stops issuing once the key is retired or compromised, and sets up a new one', async () => {
    const { signing } = setup()
    await flushPromises()
    await signing.setUp('Laptop')
    const first = signing.local.value!.keyId
    await signing.retire(first)
    expect(signing.state.value.status).toBe('retired')
    expect(signing.issuer.value).toBeNull()
    await signing.replace('Laptop 2')
    expect(signing.state.value.status).toBe('active')
    expect(signing.local.value!.keyId).not.toBe(first)
    await signing.compromise(signing.local.value!.keyId, 20_000)
    expect(signing.state.value.status).toBe('compromised')
    expect(signing.gate.value).toEqual({ ok: false, block: 'compromised' })
  })

  it('finds the key again after a reload, and says when the directory is down', async () => {
    const { signing, fake } = setup()
    await flushPromises()
    await signing.setUp('Laptop')
    await signing.reload()
    expect(signing.state.value.status).toBe('active')
    fake.raw.keys.list.mockRejectedValueOnce(new DirectoryError(0, 'network_error', 'x'))
    await signing.reload()
    expect(signing.state.value.status).toBe('unknown')
  })

  it('never gives editors or viewers an issuer key', async () => {
    for (const role of ['editor', 'viewer'] as const) {
      const { signing } = setup({ role })
      await flushPromises()
      expect(signing.gate.value).toEqual({ ok: false, block: 'role' })
      expect(signing.issuer.value).toBeNull()
    }
  })

  it('explains browsers without Ed25519 and builds without the directory', async () => {
    const unsupported = setup({ supported: false })
    await flushPromises()
    expect(unsupported.signing.state.value.status).toBe('unsupported')
    await expect(unsupported.signing.setUp('x')).rejects.toThrow()

    const none = setup({ directory: false })
    await flushPromises()
    await nextTick()
    expect(none.signing.available.value).toBe(false)
    expect(none.signing.gate.value).toEqual({ ok: false, block: 'no-directory' })
  })
})
