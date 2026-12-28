import type { PublicKeyInfo, RetireReason } from '@certinova/directory-client'
import type { CertificateRecord, ErrorCode } from '@certinova/record'

/** What reading the link gave: the record, or the code of the first problem. */
export type ParseFact =
  | { readonly ok: true; readonly record: CertificateRecord }
  | { readonly ok: false; readonly code: ErrorCode }

export type UnreachableReason = 'offline' | 'directory' | 'busy' | 'not_configured'

export type LookupFact =
  | { readonly kind: 'found'; readonly key: PublicKeyInfo }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'unreachable'; readonly reason: UnreachableReason }
  /** Not asked: the record could not be read, or it is a sample. */
  | { readonly kind: 'skipped' }

export type SignatureFact = { readonly ok: true } | { readonly ok: false; readonly code: ErrorCode }

/**
 * - `invalid`: the list failed its signature check.
 * - `stale`: a list older than one this browser already accepted for the key (a replay).
 */
export type RevocationUnavailable = 'not_configured' | 'unreachable' | 'invalid' | 'stale'

export type RevocationFact =
  | { readonly kind: 'checked'; readonly revoked: boolean }
  | { readonly kind: 'unavailable'; readonly reason: RevocationUnavailable }
  | { readonly kind: 'skipped' }

export interface VerdictFacts {
  readonly parse: ParseFact
  readonly lookup: LookupFact
  /** Null when the signature was not checked (no key). */
  readonly signature: SignatureFact | null
  readonly revocations: RevocationFact
  /** Today's day number (UTC), like the record's `t` and `x`. */
  readonly today: number
}

export type InvalidReason = 'link' | 'record' | 'signature'
export type UntrustedReason = 'key_compromised' | 'key_retired'

export type Verdict =
  | { readonly status: 'invalid'; readonly reason: InvalidReason; readonly code: ErrorCode }
  | { readonly status: 'sample' }
  | { readonly status: 'unavailable'; readonly reason: UnreachableReason }
  | { readonly status: 'not_registered' }
  | { readonly status: 'untrusted'; readonly reason: UntrustedReason; readonly since: number }
  | { readonly status: 'revoked' }
  | {
      /** Dated before the key's compromise day, so the date can't be trusted (ADR 020). */
      readonly status: 'key_reported'
      readonly since: number
      /** The day it expired, when that is before today. */
      readonly expiredOn: number | null
      readonly revocationUnknown: RevocationUnavailable | null
    }
  | {
      readonly status: 'expired'
      readonly expiredOn: number
      /** Null when the revocation list was checked and the certificate is not on it. */
      readonly revocationUnknown: RevocationUnavailable | null
    }
  | { readonly status: 'unconfirmed'; readonly reason: RevocationUnavailable }
  | {
      readonly status: 'verified'
      /** Set when the directory retired the key itself after this certificate's date. */
      readonly keyRetired?: { readonly on: number; readonly reason: RetireReason }
    }

export type VerdictStatus = Verdict['status']

/**
 * The one result the page shows. The first rule that applies wins:
 *
 * 1. invalid (link or record)  nothing else can be read
 * 2. sample                    never valid, whatever the key (SPEC §11); needs no directory
 * 3. unavailable               the directory can't be asked, so nothing is claimed
 * 4. not_registered            unknown key: the signature cannot be checked (SPEC §9.3)
 * 5. invalid (signature)       changed details, wrong key, bad signature
 * 6. untrusted                 issued on or after the key was compromised, or after it retired
 * 7. revoked                   on the directory-signed list
 * 8. key_reported              the key was reported compromised later: the signer picks `t`, so
 *                              an earlier date proves nothing (ADR 020). Never plain verified
 * 9. expired                   `x` is before today; notes when revocation was not checked
 * 10. unconfirmed              signature good, but the revocation list could not be checked, or
 *                              it was older than one already seen
 * 11. verified
 */
export function resolveVerdict(facts: VerdictFacts): Verdict {
  const { parse, lookup, signature, revocations, today } = facts
  if (!parse.ok) return { status: 'invalid', reason: invalidReason(parse.code), code: parse.code }
  const record = parse.record
  if (record.sample) return { status: 'sample' }
  if (lookup.kind === 'unreachable') return { status: 'unavailable', reason: lookup.reason }
  if (lookup.kind !== 'found') return { status: 'not_registered' }
  if (!signature?.ok) {
    const code = signature?.code ?? 'signature_invalid'
    return { status: 'invalid', reason: 'signature', code }
  }
  const untrusted = untrustedBy(lookup.key, record.issuedOn)
  if (untrusted) return { status: 'untrusted', ...untrusted }
  if (revocations.kind === 'checked' && revocations.revoked) return { status: 'revoked' }
  const unknown = revocations.kind === 'unavailable' ? revocations.reason : null
  const expiredOn =
    record.expiresOn !== undefined && record.expiresOn < today ? record.expiresOn : null
  if (lookup.key.compromisedFrom !== null) {
    return {
      status: 'key_reported',
      since: lookup.key.compromisedFrom,
      expiredOn,
      revocationUnknown: unknown,
    }
  }
  if (expiredOn !== null) {
    return { status: 'expired', expiredOn, revocationUnknown: unknown }
  }
  if (revocations.kind !== 'checked') {
    return { status: 'unconfirmed', reason: unknown ?? 'unreachable' }
  }
  const { retiredOn, retiredReason } = lookup.key
  if (retiredOn !== null && retiredReason) {
    return { status: 'verified', keyRetired: { on: retiredOn, reason: retiredReason } }
  }
  return { status: 'verified' }
}

function untrustedBy(
  key: PublicKeyInfo,
  issuedOn: number,
): { reason: UntrustedReason; since: number } | null {
  if (key.compromisedFrom !== null && issuedOn >= key.compromisedFrom) {
    return { reason: 'key_compromised', since: key.compromisedFrom }
  }
  if (key.retiredOn !== null && issuedOn > key.retiredOn) {
    return { reason: 'key_retired', since: key.retiredOn }
  }
  return null
}

const LINK_CODES: ReadonlySet<string> = new Set(['url_malformed', 'base64url_invalid'])
const SIGNATURE_CODES: ReadonlySet<string> = new Set([
  'signature_invalid',
  'signature_bad_length',
  'public_key_invalid',
  'key_id_mismatch',
])

export function invalidReason(code: ErrorCode): InvalidReason {
  if (LINK_CODES.has(code)) return 'link'
  if (SIGNATURE_CODES.has(code)) return 'signature'
  return 'record'
}

/** The signature is genuine and the key trusted: details and the picture may be shown. */
export function isSignedByIssuer(verdict: Verdict): boolean {
  return (
    verdict.status === 'verified' ||
    verdict.status === 'expired' ||
    verdict.status === 'unconfirmed' ||
    verdict.status === 'revoked' ||
    verdict.status === 'key_reported'
  )
}
