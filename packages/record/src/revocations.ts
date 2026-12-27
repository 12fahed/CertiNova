import { bytesEqual, compareBytes, concatBytes, utf8Encode } from './bytes.ts'
import { decodeCbor, encodeCbor, type CborValue } from './cbor.ts'
import { ErrorCode, RecordError, attempt, fail, ok, type Result } from './errors.ts'
import { ID_LENGTH, KEY_ID_LENGTH } from './record.ts'
import { SIGNATURE_LENGTH, deriveKeyId, verifyEd25519, type Signer } from './sign.ts'

export const REVOCATION_LIST_VERSION = 1
export const REVOCATION_SIGNATURE_PREFIX = 'certinova:revocations:v1:'

const PREFIX_BYTES = utf8Encode(REVOCATION_SIGNATURE_PREFIX)

// CBOR map keys of the signed list and of the envelope around it.
const ListKey = {
  Version: 'v',
  SignerKeyId: 'i',
  KeyId: 'k',
  Sequence: 's',
  IssuedAt: 't',
  Revoked: 'r',
} as const
const EnvelopeKey = { List: 'l', Signature: 's' } as const

const LIST_KEYS: ReadonlySet<string> = new Set(Object.values(ListKey))
const ENVELOPE_KEYS: ReadonlySet<string> = new Set(Object.values(EnvelopeKey))

export interface RevocationList {
  /** Issuer key ID (8 bytes) the list belongs to. */
  readonly keyId: Uint8Array
  /** Grows by one or more each time the list changes. */
  readonly sequence: number
  /** When the list last changed, in whole seconds since 1970-01-01 UTC. */
  readonly issuedAt: number
  /** Revoked 16-byte certificate IDs. Any order; encoding sorts them. */
  readonly ids: readonly Uint8Array[]
}

export interface VerifiedRevocationList extends RevocationList {
  /** Key ID of the directory key that signed the list. */
  readonly signerKeyId: Uint8Array
  /** True when the 16-byte certificate ID is on the list. */
  has(id: Uint8Array): boolean
}

export interface VerifyRevocationListOptions {
  /** The issuer key ID the caller asked for. A list for another key is rejected. */
  readonly keyId?: Uint8Array
}

/** Signs a list with the directory key. Returns the envelope bytes that the directory serves. */
export async function signRevocationList(
  list: RevocationList,
  signer: Signer,
): Promise<Uint8Array> {
  const cbor = encodeRevocationList(list, deriveKeyId(signer.publicKey))
  const signature = await signer.sign(concatBytes(PREFIX_BYTES, cbor))
  if (signature.length !== SIGNATURE_LENGTH) {
    throw new RecordError(ErrorCode.SignatureBadLength, 'signer returned a bad signature')
  }
  return encodeCbor(
    new Map<string, CborValue>([
      [EnvelopeKey.List, cbor],
      [EnvelopeKey.Signature, signature],
    ]),
  )
}

/** Deterministic CBOR of the inner list. Throws RecordError on invalid input. */
export function encodeRevocationList(list: RevocationList, signerKeyId: Uint8Array): Uint8Array {
  if (list.keyId.length !== KEY_ID_LENGTH || signerKeyId.length !== KEY_ID_LENGTH) {
    throw new RecordError(ErrorCode.RevocationsInvalid, `key IDs must be ${KEY_ID_LENGTH} bytes`)
  }
  const ids = [...list.ids].sort(compareBytes)
  ids.forEach((id, index) => {
    if (id.length !== ID_LENGTH) {
      throw new RecordError(ErrorCode.RevocationsInvalid, `IDs must be ${ID_LENGTH} bytes`)
    }
    if (index > 0 && compareBytes(ids[index - 1]!, id) === 0) {
      throw new RecordError(ErrorCode.RevocationsInvalid, 'duplicate certificate ID')
    }
  })
  return encodeCbor(
    new Map<string, CborValue>([
      [ListKey.Version, REVOCATION_LIST_VERSION],
      [ListKey.SignerKeyId, signerKeyId],
      [ListKey.KeyId, list.keyId],
      [ListKey.Sequence, list.sequence],
      [ListKey.IssuedAt, list.issuedAt],
      [ListKey.Revoked, concatBytes(...ids)],
    ]),
  )
}

/**
 * Decodes a signed revocation list and checks it against pinned directory public keys.
 * Expected failures come back as a Failure with a stable code; nothing throws.
 */
export function verifyRevocationList(
  envelope: Uint8Array,
  directoryKeys: Uint8Array | readonly Uint8Array[],
  options: VerifyRevocationListOptions = {},
): Result<VerifiedRevocationList> {
  const decoded = attempt(() => decodeEnvelope(envelope))
  if (!decoded.ok) return decoded
  const { cbor, signature } = decoded.value
  if (signature.length !== SIGNATURE_LENGTH) {
    return fail(ErrorCode.SignatureBadLength, `signature must be ${SIGNATURE_LENGTH} bytes`)
  }
  const parsed = attempt(() => parseList(cbor))
  if (!parsed.ok) return parsed
  const list = parsed.value

  const pinned = directoryKeys instanceof Uint8Array ? [directoryKeys] : directoryKeys
  const signerKey = pinned.find(
    (key) => key.length === 32 && bytesEqual(deriveKeyId(key), list.signerKeyId),
  )
  if (!signerKey) {
    return fail(ErrorCode.RevocationsUnknownSigner, 'list is not signed by a pinned directory key')
  }
  if (!verifyEd25519(signature, concatBytes(PREFIX_BYTES, cbor), signerKey)) {
    return fail(ErrorCode.SignatureInvalid, 'revocation list signature does not verify')
  }
  if (options.keyId && !bytesEqual(options.keyId, list.keyId)) {
    return fail(ErrorCode.KeyIdMismatch, 'revocation list is for another key')
  }
  return ok(list)
}

function decodeEnvelope(bytes: Uint8Array): { cbor: Uint8Array; signature: Uint8Array } {
  const value = decodeCbor(bytes, { maxDepth: 1 })
  if (!(value instanceof Map)) throw invalid('envelope is not a map')
  for (const key of value.keys()) {
    if (!ENVELOPE_KEYS.has(key)) throw invalid(`unknown envelope key ${JSON.stringify(key)}`)
  }
  const cbor = value.get(EnvelopeKey.List)
  const signature = value.get(EnvelopeKey.Signature)
  if (!(cbor instanceof Uint8Array) || !(signature instanceof Uint8Array)) {
    throw invalid('envelope needs the list and the signature as bytes')
  }
  return { cbor, signature }
}

function parseList(cbor: Uint8Array): VerifiedRevocationList {
  const map = decodeCbor(cbor, { maxDepth: 1 })
  if (!(map instanceof Map)) throw invalid('list is not a map')
  const version = map.get(ListKey.Version)
  if (version !== REVOCATION_LIST_VERSION) {
    throw new RecordError(
      ErrorCode.RevocationsBadVersion,
      `unsupported revocation list version ${String(version)}`,
    )
  }
  for (const key of map.keys()) {
    if (!LIST_KEYS.has(key)) throw invalid(`unknown list key ${JSON.stringify(key)}`)
  }
  const signerKeyId = bytesField(map, ListKey.SignerKeyId, KEY_ID_LENGTH)
  const keyId = bytesField(map, ListKey.KeyId, KEY_ID_LENGTH)
  const sequence = uintField(map, ListKey.Sequence)
  const issuedAt = uintField(map, ListKey.IssuedAt)
  const packed = map.get(ListKey.Revoked)
  if (!(packed instanceof Uint8Array) || packed.length % ID_LENGTH !== 0) {
    throw invalid(`"r" must be a multiple of ${ID_LENGTH} bytes`)
  }
  const ids: Uint8Array[] = []
  for (let offset = 0; offset < packed.length; offset += ID_LENGTH) {
    const id = packed.slice(offset, offset + ID_LENGTH)
    if (ids.length > 0 && compareBytes(ids[ids.length - 1]!, id) >= 0) {
      throw invalid('certificate IDs must be sorted and unique')
    }
    ids.push(id)
  }
  return { keyId, sequence, issuedAt, ids, signerKeyId, has: (id) => contains(ids, id) }
}

function bytesField(map: ReadonlyMap<string, CborValue>, key: string, length: number): Uint8Array {
  const value = map.get(key)
  if (!(value instanceof Uint8Array) || value.length !== length) {
    throw invalid(`"${key}" must be ${length} bytes`)
  }
  return value
}

function uintField(map: ReadonlyMap<string, CborValue>, key: string): number {
  const value = map.get(key)
  if (typeof value !== 'number') throw invalid(`"${key}" must be an unsigned integer`)
  return value
}

// Binary search over the sorted IDs.
function contains(ids: readonly Uint8Array[], id: Uint8Array): boolean {
  let low = 0
  let high = ids.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const order = compareBytes(ids[mid]!, id)
    if (order === 0) return true
    if (order < 0) low = mid + 1
    else high = mid - 1
  }
  return false
}

function invalid(message: string): RecordError {
  return new RecordError(ErrorCode.RevocationsInvalid, message)
}
