import { bytesEqual, concatBytes, utf8Encode } from './bytes.ts'
import { sha256Prefix } from './digest.ts'
import { ErrorCode, RecordError } from './errors.ts'
import { cryptoRandom, type RandomSource } from './random.ts'
import { NAME_HASH_LENGTH, SALT_LENGTH, type CertificateRecord, type Recipient } from './record.ts'

// Unicode White_Space plus U+FEFF. Listed explicitly so other implementations match exactly.
const SPACE =
  '\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF'
const EDGES = new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, 'gu')
const RUNS = new RegExp(`[${SPACE}]+`, 'gu')

/** NFC, trim, locale-independent lower case, collapse whitespace runs to one U+0020. */
export function normaliseName(name: string): string {
  return name.normalize('NFC').replace(EDGES, '').toLowerCase().replace(RUNS, ' ')
}

/** First 16 bytes of SHA-256(salt || UTF-8(normaliseName(name))). */
export function hashName(name: string, salt: Uint8Array): Uint8Array {
  if (salt.length !== SALT_LENGTH) {
    throw new RecordError(ErrorCode.RecordInvalidLength, `salt must be ${SALT_LENGTH} bytes`)
  }
  return sha256Prefix(concatBytes(salt, utf8Encode(normaliseName(name))), NAME_HASH_LENGTH)
}

export function createHashedRecipient(
  name: string,
  random: RandomSource = cryptoRandom,
): Recipient {
  const salt = random(SALT_LENGTH)
  return { kind: 'hashed', nameHash: hashName(name, salt), salt }
}

/** Compares a typed name with the record, after normalising both sides. */
export function matchesName(record: CertificateRecord, typedName: string): boolean {
  const { recipient } = record
  if (recipient.kind === 'name') return normaliseName(recipient.name) === normaliseName(typedName)
  return bytesEqual(hashName(typedName, recipient.salt), recipient.nameHash)
}
