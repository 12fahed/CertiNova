import { base64UrlDecode, base64UrlEncode } from './base64url.ts'
import { utf8Encode } from './bytes.ts'
import { ErrorCode, RecordError, attempt, fail, type Result } from './errors.ts'
import { decodeRecord, type CertificateRecord } from './record.ts'
import { verifySignedRecord } from './sign.ts'

/** Above this many bytes the QR code gets dense: warn the designer. */
export const URL_WARN_BYTES = 700
/** Above this many bytes the QR code is too dense to scan reliably: block the export. */
export const URL_MAX_BYTES = 1200

export type UrlSizeStatus = 'ok' | 'warn' | 'block'

export interface SignedPayload {
  readonly cbor: Uint8Array
  readonly signature: Uint8Array
}

export type PublicKeyResolver = (
  keyId: Uint8Array,
) => Uint8Array | undefined | Promise<Uint8Array | undefined>

export function checkUrlSize(url: string): UrlSizeStatus {
  const size = utf8Encode(url).length
  if (size > URL_MAX_BYTES) return 'block'
  if (size > URL_WARN_BYTES) return 'warn'
  return 'ok'
}

/** `https://<origin>/#<base64url(cbor)>.<base64url(signature)>` */
export function buildVerifyUrl(origin: string, payload: SignedPayload): string {
  return `${normaliseOrigin(origin)}/#${encodeFragment(payload)}`
}

export function encodeFragment(payload: SignedPayload): string {
  return `${base64UrlEncode(payload.cbor)}.${base64UrlEncode(payload.signature)}`
}

function normaliseOrigin(origin: string): string {
  let url: URL
  try {
    url = new URL(origin)
  } catch {
    throw new RecordError(ErrorCode.UrlInvalidOrigin, `invalid verify origin "${origin}"`)
  }
  const bare =
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    !origin.includes('?') &&
    !origin.includes('#')
  if (!bare) {
    throw new RecordError(
      ErrorCode.UrlInvalidOrigin,
      `verify origin must be a bare origin: "${origin}"`,
    )
  }
  return url.origin
}

/** Accepts a full verify URL, a `#fragment`, or a bare fragment. Does not check the origin. */
export function parseVerifyUrl(input: string): Result<SignedPayload> {
  const text = input.trim()
  const hash = text.indexOf('#')
  if (hash === -1 && /[/:]/.test(text)) return fail(ErrorCode.UrlMalformed, 'URL has no fragment')
  const parts = (hash === -1 ? text : text.slice(hash + 1)).split('.')
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    return fail(ErrorCode.UrlMalformed, 'fragment must be <record>.<signature>')
  }
  const [record, signature] = parts as [string, string]
  return attempt(() => ({ cbor: base64UrlDecode(record), signature: base64UrlDecode(signature) }))
}

/** Parses a verify URL, looks up the issuer key by key ID and checks the signature. */
export async function verifyRecordUrl(
  input: string,
  resolvePublicKey: PublicKeyResolver,
): Promise<Result<CertificateRecord>> {
  const payload = parseVerifyUrl(input)
  if (!payload.ok) return payload
  const decoded = decodeRecord(payload.value.cbor)
  if (!decoded.ok) return decoded
  const publicKey = await resolvePublicKey(decoded.value.keyId)
  if (!publicKey) return fail(ErrorCode.UnknownKey, 'issuer key not found')
  return verifySignedRecord(payload.value.cbor, payload.value.signature, publicKey)
}
