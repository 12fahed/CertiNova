// Stable error codes. These are part of the public contract: never rename or reuse one.
export const ErrorCode = {
  CborTruncated: 'cbor_truncated',
  CborMalformed: 'cbor_malformed',
  CborNonCanonical: 'cbor_non_canonical',
  CborIndefiniteLength: 'cbor_indefinite_length',
  CborUnsupportedType: 'cbor_unsupported_type',
  CborIntOutOfRange: 'cbor_int_out_of_range',
  CborInvalidUtf8: 'cbor_invalid_utf8',
  CborUnsortedKeys: 'cbor_unsorted_keys',
  CborDuplicateKey: 'cbor_duplicate_key',
  CborTrailingBytes: 'cbor_trailing_bytes',

  RecordNotMap: 'record_not_map',
  RecordUnsupportedVersion: 'record_unsupported_version',
  RecordUnknownKey: 'record_unknown_key',
  RecordMissingField: 'record_missing_field',
  RecordInvalidField: 'record_invalid_field',
  RecordInvalidLength: 'record_invalid_length',
  RecordNameConflict: 'record_name_conflict',
  RecordIncompletePrivacy: 'record_incomplete_privacy',
  RecordExpiryBeforeIssue: 'record_expiry_before_issue',
  RecordInvalidSampleFlag: 'record_invalid_sample_flag',
  RecordEmptyFields: 'record_empty_fields',

  SignatureInvalid: 'signature_invalid',
  SignatureBadLength: 'signature_bad_length',
  PublicKeyInvalid: 'public_key_invalid',
  KeyIdMismatch: 'key_id_mismatch',
  UnknownKey: 'unknown_key',

  UrlMalformed: 'url_malformed',
  UrlInvalidOrigin: 'url_invalid_origin',
  Base64UrlInvalid: 'base64url_invalid',

  ShortIdInvalid: 'short_id_invalid',

  RevocationsInvalid: 'revocations_invalid',
  RevocationsBadVersion: 'revocations_bad_version',
  RevocationsUnknownSigner: 'revocations_unknown_signer',

  PngInvalid: 'png_invalid',
  PngCrcMismatch: 'png_crc_mismatch',
  EmbedNotFound: 'embed_not_found',
  EmbedMultiple: 'embed_multiple',
  EmbedInvalid: 'embed_invalid',
} as const

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

export const ERROR_CODES: readonly ErrorCode[] = Object.freeze(Object.values(ErrorCode))

export class RecordError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string = code) {
    super(message)
    this.name = 'RecordError'
    this.code = code
  }
}

export interface Failure {
  readonly ok: false
  readonly code: ErrorCode
  readonly message: string
}

export type Result<T> = { readonly ok: true; readonly value: T } | Failure

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}

export function fail(code: ErrorCode, message: string = code): Failure {
  return { ok: false, code, message }
}

// Runs code that throws RecordError and turns expected failures into a Result.
export function attempt<T>(run: () => T): Result<T> {
  try {
    return ok(run())
  } catch (error) {
    if (error instanceof RecordError) return fail(error.code, error.message)
    throw error
  }
}
