import * as ed from '@noble/ed25519'
import { sha512 } from '@noble/hashes/sha2.js'
import { bytesEqual, concatBytes, utf8Encode } from './bytes.ts'
import { sha256Prefix } from './digest.ts'
import { ErrorCode, RecordError, fail, ok, type Result } from './errors.ts'
import { KEY_ID_LENGTH, decodeRecord, encodeRecord, type CertificateRecord } from './record.ts'

export const SIGNATURE_PREFIX = 'certinova:v1:'
export const PUBLIC_KEY_LENGTH = 32
export const SEED_LENGTH = 32
export const SIGNATURE_LENGTH = 64

const PREFIX_BYTES = utf8Encode(SIGNATURE_PREFIX)

/** Signs arbitrary bytes with Ed25519. Lets non-extractable web keys or an OS keychain plug in. */
export interface Signer {
  readonly publicKey: Uint8Array
  sign(message: Uint8Array): Promise<Uint8Array>
}

export interface SignedRecord {
  readonly record: CertificateRecord
  readonly cbor: Uint8Array
  readonly signature: Uint8Array
}

// noble needs a synchronous SHA-512; set it lazily so importing has no side effects.
function edReady(): typeof ed {
  ed.hashes.sha512 ??= sha512
  return ed
}

/** Default signer from a raw 32-byte Ed25519 seed (RFC 8032 private key). */
export function createSeedSigner(seed: Uint8Array): Signer {
  if (seed.length !== SEED_LENGTH) throw new RangeError(`seed must be ${SEED_LENGTH} bytes`)
  const secret = seed.slice()
  const publicKey = edReady().getPublicKey(secret)
  return {
    publicKey,
    sign: async (message) => edReady().sign(message, secret),
  }
}

/** First 8 bytes of SHA-256 over the raw 32-byte public key. */
export function deriveKeyId(publicKey: Uint8Array): Uint8Array {
  if (publicKey.length !== PUBLIC_KEY_LENGTH) {
    throw new RecordError(
      ErrorCode.PublicKeyInvalid,
      `public key must be ${PUBLIC_KEY_LENGTH} bytes`,
    )
  }
  return sha256Prefix(publicKey, KEY_ID_LENGTH)
}

/** The exact bytes that are signed: ASCII "certinova:v1:" followed by the CBOR record. */
export function signingMessage(cbor: Uint8Array): Uint8Array {
  return concatBytes(PREFIX_BYTES, cbor)
}

export async function signRecord(record: CertificateRecord, signer: Signer): Promise<SignedRecord> {
  if (!bytesEqual(record.keyId, deriveKeyId(signer.publicKey))) {
    throw new RecordError(ErrorCode.KeyIdMismatch, 'record key ID does not match the signer')
  }
  const cbor = encodeRecord(record)
  const signature = await signer.sign(signingMessage(cbor))
  if (signature.length !== SIGNATURE_LENGTH) {
    throw new RecordError(ErrorCode.SignatureBadLength, 'signer returned a bad signature')
  }
  return { record, cbor, signature }
}

/**
 * Decodes and checks a signed record against a known issuer public key.
 * Expected failures come back as a Failure with a stable code; nothing throws.
 */
export function verifySignedRecord(
  cbor: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array,
): Result<CertificateRecord> {
  if (signature.length !== SIGNATURE_LENGTH) {
    return fail(ErrorCode.SignatureBadLength, `signature must be ${SIGNATURE_LENGTH} bytes`)
  }
  if (publicKey.length !== PUBLIC_KEY_LENGTH) {
    return fail(ErrorCode.PublicKeyInvalid, `public key must be ${PUBLIC_KEY_LENGTH} bytes`)
  }
  const decoded = decodeRecord(cbor)
  if (!decoded.ok) return decoded
  if (!bytesEqual(decoded.value.keyId, deriveKeyId(publicKey))) {
    return fail(ErrorCode.KeyIdMismatch, 'record was not issued with this key')
  }
  return verifyEd25519(signature, signingMessage(cbor), publicKey)
    ? ok(decoded.value)
    : fail(ErrorCode.SignatureInvalid, 'signature does not verify')
}

// Strict RFC 8032 verification (not ZIP-215). False for any malformed input.
export function verifyEd25519(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  try {
    return edReady().verify(signature, message, publicKey, { zip215: false })
  } catch {
    return false
  }
}
