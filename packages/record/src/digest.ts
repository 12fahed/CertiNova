import { sha256 } from '@noble/hashes/sha2.js'
import { DESIGN_HASH_LENGTH } from './record.ts'

export function sha256Prefix(data: Uint8Array, length: number): Uint8Array {
  return sha256(data).slice(0, length)
}

/** First 16 bytes of SHA-256 over the published design snapshot bytes. */
export function computeDesignHash(snapshot: Uint8Array): Uint8Array {
  return sha256Prefix(snapshot, DESIGN_HASH_LENGTH)
}
