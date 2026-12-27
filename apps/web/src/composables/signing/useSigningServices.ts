import { inject, type App, type InjectionKey } from 'vue'
import { createDirectoryClient, type DirectoryClient } from '@certinova/directory-client'
import {
  createDeviceKeyStore,
  memoryKeyRecords,
  type DeviceKeyStore,
} from '@/lib/signing/device-key-store.ts'
import { ed25519Supported } from '@/lib/signing/ed25519.ts'
import { indexedDbKeyRecords } from '@/lib/signing/indexeddb.ts'
import { createRevocationReader, type RevocationReader } from '@/lib/signing/revocations.ts'

/** What verifiable issuing runs on. Without a directory URL, `directory` is null. */
export interface SigningServices {
  readonly directory: DirectoryClient | null
  readonly revocations: RevocationReader | null
  readonly keyStore: DeviceKeyStore
  readonly ed25519: () => Promise<boolean>
}

const key: InjectionKey<SigningServices> = Symbol('signing-services')

export interface SigningServicesOptions {
  readonly directoryUrl: string | null
  readonly accessToken: () => Promise<string | null>
}

/** The app's services: the directory over fetch and device keys in IndexedDB. */
export function createSigningServices(options: SigningServicesOptions): SigningServices {
  const records = typeof indexedDB === 'undefined' ? memoryKeyRecords() : indexedDbKeyRecords()
  const keyStore = createDeviceKeyStore(records)
  if (!options.directoryUrl) {
    return { directory: null, revocations: null, keyStore, ed25519: () => ed25519Supported() }
  }
  const directory = createDirectoryClient({
    baseUrl: options.directoryUrl,
    getAccessToken: options.accessToken,
  })
  // Revocation lists are cached for a minute by the browser; revalidate so a change shows at once.
  const fresh = createDirectoryClient({
    baseUrl: options.directoryUrl,
    fetch: (input, init) => fetch(input, { ...init, cache: 'no-cache' }),
  })
  return {
    directory,
    revocations: createRevocationReader(fresh),
    keyStore,
    ed25519: () => ed25519Supported(),
  }
}

export function signingServicesPlugin(services: SigningServices) {
  return {
    install(app: App): void {
      app.provide(key, services)
    },
  }
}

const offline: SigningServices = {
  directory: null,
  revocations: null,
  keyStore: createDeviceKeyStore(memoryKeyRecords()),
  ed25519: async () => false,
}

export function useSigningServices(): SigningServices {
  return inject(key, offline)
}
