import { deriveKeyId } from '@certinova/record'
import { toHex } from './hex.ts'

/** This device's signing key for one user in one team. The private key never leaves the browser. */
export interface DeviceKey {
  readonly userId: string
  readonly teamId: string
  /** 16 lower-case hex characters: `SHA-256(public key)[0..8]`. */
  readonly keyId: string
  /** Raw 32-byte Ed25519 public key. */
  readonly publicKey: Uint8Array
  /** The private key is non-extractable. */
  readonly keyPair: CryptoKeyPair
  readonly label: string
  /** Unix ms. */
  readonly createdAt: number
}

/** Where device keys are kept: IndexedDB in the app, memory in tests. */
export interface DeviceKeyRecords {
  get(id: string): Promise<DeviceKey | undefined>
  put(id: string, key: DeviceKey): Promise<void>
  delete(id: string): Promise<void>
}

export interface DeviceKeyStore {
  get(userId: string, teamId: string): Promise<DeviceKey | null>
  /** Makes a new non-extractable Ed25519 key and keeps it, replacing any earlier one. */
  create(userId: string, teamId: string, label: string): Promise<DeviceKey>
  delete(userId: string, teamId: string): Promise<void>
}

export interface DeviceKeyStoreOptions {
  readonly subtle?: SubtleCrypto
  readonly now?: () => number
}

const recordId = (userId: string, teamId: string) => `${userId}:${teamId.toLowerCase()}`

export function createDeviceKeyStore(
  records: DeviceKeyRecords,
  options: DeviceKeyStoreOptions = {},
): DeviceKeyStore {
  const subtle = () => options.subtle ?? globalThis.crypto.subtle
  const now = options.now ?? Date.now
  return {
    async get(userId, teamId) {
      return (await records.get(recordId(userId, teamId))) ?? null
    },
    async create(userId, teamId, label) {
      const keyPair = (await subtle().generateKey({ name: 'Ed25519' }, false, [
        'sign',
        'verify',
      ])) as CryptoKeyPair
      // Public keys are always extractable; the private key is not.
      const publicKey = new Uint8Array(await subtle().exportKey('raw', keyPair.publicKey))
      const key: DeviceKey = {
        userId,
        teamId: teamId.toLowerCase(),
        keyId: toHex(deriveKeyId(publicKey)),
        publicKey,
        keyPair,
        label,
        createdAt: now(),
      }
      await records.put(recordId(userId, teamId), key)
      return key
    },
    async delete(userId, teamId) {
      await records.delete(recordId(userId, teamId))
    },
  }
}

/** For tests and as a fallback when IndexedDB is unavailable. Keys are lost on reload. */
export function memoryKeyRecords(): DeviceKeyRecords {
  const map = new Map<string, DeviceKey>()
  return {
    get: async (id) => map.get(id),
    put: async (id, key) => void map.set(id, key),
    delete: async (id) => void map.delete(id),
  }
}
