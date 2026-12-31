// The directory API contract, shared by the Worker and its clients.

/** Stable error codes. Clients branch on these, so never rename or reuse one. */
export const ErrorCode = {
  BadRequest: 'bad_request',
  InvalidJson: 'invalid_json',
  InvalidBody: 'invalid_body',
  PayloadTooLarge: 'payload_too_large',
  UnsupportedMediaType: 'unsupported_media_type',
  NotFound: 'not_found',
  Internal: 'internal_error',

  MissingToken: 'missing_token',
  InvalidToken: 'invalid_token',
  AuthUnavailable: 'auth_unavailable',
  NotMember: 'not_member',
  Forbidden: 'forbidden',
  RateLimited: 'rate_limited',

  ProofExpired: 'proof_expired',
  ProofInvalid: 'proof_invalid',
  KeyExists: 'key_exists',
  KeyLimit: 'key_limit',
  KeyNotFound: 'key_not_found',
  KeyCompromised: 'key_compromised',
  CompromiseLater: 'compromise_later',

  DomainInvalid: 'domain_invalid',
  DomainNotFound: 'domain_not_found',
  DomainLimit: 'domain_limit',
  DomainTaken: 'domain_taken',
  CheckTooSoon: 'check_too_soon',
  DnsUnavailable: 'dns_unavailable',

  RevocationLimit: 'revocation_limit',

  FontLicenceRequired: 'font_licence_required',
  DesignTooLarge: 'design_too_large',
  DesignLimit: 'design_limit',
  DesignNotFound: 'design_not_found',
  StorageUnavailable: 'storage_unavailable',

  ReportTargetNotFound: 'report_target_not_found',
  ReportLimit: 'report_limit',
} as const

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode]

export interface ErrorBody {
  error: { code: ErrorCode; message: string }
}

export const LIMITS = {
  activeKeysPerTeam: 20,
  keyLabelLength: 64,
  proofWindowMs: 5 * 60_000,
  domainsPerTeam: 10,
  domainCheckIntervalMs: 30_000,
  revocationsPerCall: 5_000,
  revocationsPerKey: 100_000,
  designsPerTeam: 25,
  designBytes: 10 * 1024 * 1024,
  reportMessageLength: 1_000,
} as const

export const REGISTER_PREFIX = 'certinova:register:'

/**
 * The text a new key signs (UTF-8, Ed25519) to prove the caller holds it. `teamId` is the
 * lower-case UUID, `publicKey` the base64url sent in the request, `issuedAt` Unix ms.
 */
export function registrationMessage(teamId: string, publicKey: string, issuedAt: number): string {
  return `${REGISTER_PREFIX}${teamId}:${publicKey}:${issuedAt}`
}

export type KeyStatus = 'active' | 'retired' | 'compromised'

/**
 * Why the directory retired a key on its own: the team was deleted, or the person who
 * registered it left the team. Null when the team retired it.
 */
export const RETIRE_REASONS = ['team_deleted', 'member_left'] as const
export type RetireReason = (typeof RETIRE_REASONS)[number]
export type DomainStatus = 'pending' | 'verified' | 'failed'

export const REVOCATION_REASONS = [
  'unspecified',
  'issued_in_error',
  'superseded',
  'withdrawn',
  'key_compromise',
  'fraud',
] as const
export type RevocationReason = (typeof REVOCATION_REASONS)[number]

export const REPORT_REASONS = [
  'impersonation',
  'fraudulent_certificates',
  'compromised_key',
  'spam',
  'other',
] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

/** A key as team members see it. Times are ISO 8601. */
export interface TeamKey {
  keyId: string
  publicKey: string
  label: string
  status: KeyStatus
  createdAt: string
  createdBy: string
  retiredAt: string | null
  /** Set when the directory retired the key itself. Older directories leave it out. */
  retiredReason?: RetireReason | null
  /** Day number: certificates with `t` on or after it do not verify. */
  compromisedFrom: number | null
}

/** A key as verifiers see it. Dates are day numbers, as in the record's `t`. */
export interface PublicKeyInfo {
  keyId: string
  publicKey: string
  status: KeyStatus
  createdOn: number
  retiredOn: number | null
  /** Set when the directory retired the key itself. Older directories leave it out. */
  retiredReason?: RetireReason | null
  compromisedFrom: number | null
  issuer: { id: string; name: string; domains: string[] }
}

export interface TeamDomain {
  domain: string
  status: DomainStatus
  record: { type: 'TXT'; name: string; value: string }
  createdAt: string
  verifiedAt: string | null
  lastCheckedAt: string | null
}

export interface RevocationChange {
  keyId: string
  /** IDs added (revoke) or removed (undo). Repeats count zero. */
  changed: number
  /** Version of the key's revocation list after the call. */
  sequence: number
}

export interface PublishedDesign {
  /** Lower-case hex of SHA-256(bytes)[0..16]: the record's `d`. */
  hash: string
  size: number
  createdAt: string
  createdBy: string
}

export interface DirectoryKeyInfo {
  algorithm: 'Ed25519'
  keyId: string
  publicKey: string
}
