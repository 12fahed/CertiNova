import { inject, shallowRef, type App, type InjectionKey, type Ref } from 'vue'
import type { KeyProvider } from '@/lib/generate/index.ts'

/** The signing key verifiable batches use. Sign-in (P7) and key registration (P8) provide it. */
export interface IssuerKey {
  readonly provider: KeyProvider
  /** The registered public key's ID, stored with each batch. */
  readonly keyId: string | null
  /** "Signed by Meera Kapoor for Riverside Institute", with the verified domain. */
  readonly signedBy: {
    readonly name: string
    readonly organisation?: string
    readonly domain?: string
  }
}

const key: InjectionKey<Readonly<Ref<IssuerKey | null>>> = Symbol('issuer-key')

/** P8 installs this with the key the person registered; null while there is none. */
export function issuerKeyPlugin(source: Readonly<Ref<IssuerKey | null>>) {
  return {
    install(app: App): void {
      app.provide(key, source)
    },
  }
}

const none = shallowRef<IssuerKey | null>(null)

export function useIssuerKey(): Readonly<Ref<IssuerKey | null>> {
  return inject(key, none)
}
