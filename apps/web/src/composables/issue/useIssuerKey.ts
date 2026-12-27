import { inject, provide, shallowRef, type App, type InjectionKey, type Ref } from 'vue'
import type { KeyProvider } from '@/lib/generate/index.ts'

/** The signing key verifiable batches use: this device's registered key in the open team. */
export interface IssuerKey {
  readonly provider: KeyProvider
  /** The registered public key's ID, stored with each batch. */
  readonly keyId: string | null
  /** "Signed by Riverside Institute", with the verified domain. */
  readonly signedBy: {
    readonly name: string
    readonly organisation?: string
    readonly domain?: string
  }
}

const key: InjectionKey<Readonly<Ref<IssuerKey | null>>> = Symbol('issuer-key')

/** Tests install a fixed key; the session provides the device key (`provideIssuerKey`). */
export function issuerKeyPlugin(source: Readonly<Ref<IssuerKey | null>>) {
  return {
    install(app: App): void {
      app.provide(key, source)
    },
  }
}

export function provideIssuerKey(source: Readonly<Ref<IssuerKey | null>>): void {
  provide(key, source)
}

const none = shallowRef<IssuerKey | null>(null)

export function useIssuerKey(): Readonly<Ref<IssuerKey | null>> {
  return inject(key, none)
}
