export { ERROR_CODES, ErrorCode, RecordError } from './errors.ts'
export type { Failure, Result } from './errors.ts'

export {
  DESIGN_HASH_LENGTH,
  ID_LENGTH,
  KEY_ID_LENGTH,
  NAME_HASH_LENGTH,
  RECORD_VERSION,
  RecordKey,
  SALT_LENGTH,
  decodeRecord,
  encodeRecord,
  isSupportedRecordVersion,
  parseRecordMap,
} from './record.ts'
export type { CertificateRecord, Recipient } from './record.ts'

export { createRecord } from './create.ts'
export type { CreateRecordOptions, RecordInput } from './create.ts'

export {
  PUBLIC_KEY_LENGTH,
  SEED_LENGTH,
  SIGNATURE_LENGTH,
  SIGNATURE_PREFIX,
  createSeedSigner,
  deriveKeyId,
  signRecord,
  signingMessage,
  verifyEd25519,
  verifySignedRecord,
} from './sign.ts'
export type { SignedRecord, Signer } from './sign.ts'

export {
  REVOCATION_LIST_VERSION,
  REVOCATION_SIGNATURE_PREFIX,
  encodeRevocationList,
  signRevocationList,
  verifyRevocationList,
} from './revocations.ts'
export type {
  RevocationList,
  VerifiedRevocationList,
  VerifyRevocationListOptions,
} from './revocations.ts'

export {
  URL_MAX_BYTES,
  URL_WARN_BYTES,
  buildVerifyUrl,
  checkUrlSize,
  encodeFragment,
  parseVerifyUrl,
  verifyRecordUrl,
} from './url.ts'
export type { PublicKeyResolver, SignedPayload, UrlSizeStatus } from './url.ts'

export { createHashedRecipient, hashName, matchesName, normaliseName } from './privacy.ts'
export { parseShortId, shortId, shortIdMatches } from './short-id.ts'
export { fromEpochDays, toEpochDays } from './days.ts'
export { computeDesignHash } from './digest.ts'
export { base64UrlDecode, base64UrlEncode } from './base64url.ts'
export { decodeCbor, encodeCbor } from './cbor.ts'
export type { CborMap, CborValue, DecodeOptions } from './cbor.ts'
export type { RandomSource } from './random.ts'
