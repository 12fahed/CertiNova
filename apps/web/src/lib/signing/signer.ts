import type { Signer } from '@certinova/record'
import type { DeviceKey } from './device-key-store.ts'

/** A record `Signer` over the device key. Signs on the main thread with Web Crypto. */
export function deviceSigner(
  key: Pick<DeviceKey, 'publicKey' | 'keyPair'>,
  subtle: SubtleCrypto = globalThis.crypto.subtle,
): Signer {
  return {
    publicKey: key.publicKey,
    async sign(message) {
      const signature = await subtle.sign(
        'Ed25519',
        key.keyPair.privateKey,
        new Uint8Array(message),
      )
      return new Uint8Array(signature)
    },
  }
}
