import { utf8Encode } from './bytes.ts'
import { sha256Prefix } from './digest.ts'
import { createSeedSigner, deriveKeyId } from './sign.ts'
import type { CertificateRecord } from './record.ts'

export const fixed = (label: string, length: number): Uint8Array =>
  sha256Prefix(utf8Encode(`fixture:${label}`), length)

export const signer = createSeedSigner(fixed('seed', 32))
export const otherSigner = createSeedSigner(fixed('other-seed', 32))
export const keyId = deriveKeyId(signer.publicKey)

export function sampleRecord(overrides: Partial<CertificateRecord> = {}): CertificateRecord {
  return {
    version: 1,
    id: fixed('id', 16),
    keyId,
    issuedOn: 20788,
    recipient: { kind: 'name', name: 'Ada Lovelace' },
    project: 'Introduction to Computing',
    fields: {},
    sample: false,
    ...overrides,
  }
}

// Counter-based random source for reproducible tests.
export function counterRandom(): (length: number) => Uint8Array {
  let counter = 0
  return (length) => fixed(`random:${counter++}`, length)
}
