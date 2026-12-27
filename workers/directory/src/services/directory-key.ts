import { base64UrlEncode, createSeedSigner, deriveKeyId, type Signer } from '@certinova/record'
import { decodeBase64Url, toHex } from '../encoding.ts'

/** The directory's own Ed25519 key. It signs revocation lists, never certificates. */
export interface DirectoryKey {
  readonly signer: Signer
  readonly keyId: string
  readonly publicKey: string
}

export function directoryKeyFromSeed(seed: string): DirectoryKey {
  const bytes = decodeBase64Url(seed?.trim() ?? '', 32)
  if (!bytes) throw new Error('DIRECTORY_SIGNING_KEY must be a base64url 32-byte seed')
  const signer = createSeedSigner(bytes)
  return {
    signer,
    keyId: toHex(deriveKeyId(signer.publicKey)),
    publicKey: base64UrlEncode(signer.publicKey),
  }
}
