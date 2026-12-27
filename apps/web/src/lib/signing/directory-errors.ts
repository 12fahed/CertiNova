import { DirectoryError, ErrorCode, LIMITS } from '@certinova/directory-client'
import { plural } from '@/lib/format.ts'

const messages: Partial<Record<string, string>> = {
  network_error: 'Can’t reach the CertiNova directory. Check your connection and try again.',
  http_error: 'The CertiNova directory had a problem. Try again in a minute.',
  [ErrorCode.Internal]: 'The CertiNova directory had a problem. Try again in a minute.',
  [ErrorCode.MissingToken]: 'You’re signed out. Sign in again.',
  [ErrorCode.InvalidToken]: 'Your session ran out. Sign in again.',
  [ErrorCode.AuthUnavailable]: 'Sign-in can’t be checked right now. Try again in a minute.',
  [ErrorCode.NotMember]: 'You’re no longer in this team.',
  [ErrorCode.Forbidden]: 'Only owners and admins can do this.',
  [ErrorCode.RateLimited]: 'Too many changes at once. Wait a minute, then try again.',
  [ErrorCode.ProofExpired]: 'This device’s clock looks wrong. Set the right time, then try again.',
  [ErrorCode.ProofInvalid]: 'This device’s key could not prove itself. Set up signing again.',
  [ErrorCode.KeyExists]: 'This key is already registered.',
  [ErrorCode.KeyLimit]: `The team has ${LIMITS.activeKeysPerTeam} active keys, the most it can. Retire one first.`,
  [ErrorCode.KeyNotFound]: 'The directory doesn’t know this key.',
  [ErrorCode.KeyCompromised]: 'This key is marked compromised, so it can’t be retired.',
  [ErrorCode.CompromiseLater]: 'The date can only move earlier.',
  [ErrorCode.DomainInvalid]: 'Enter a domain name like example.edu, without https:// or a path.',
  [ErrorCode.DomainNotFound]: 'This domain is no longer on the team.',
  [ErrorCode.DomainLimit]: `A team can have up to ${LIMITS.domainsPerTeam} domains. Remove one first.`,
  [ErrorCode.DomainTaken]: 'Another team has already verified this domain.',
  [ErrorCode.DnsUnavailable]: 'DNS could not be checked right now. Try again in a minute.',
  [ErrorCode.RevocationLimit]: 'This key has reached its limit of revoked certificates.',
  [ErrorCode.FontLicenceRequired]: 'Confirm that the uploaded fonts may be shared first.',
  [ErrorCode.DesignTooLarge]: 'The design is over 10 MB, too large to show on the verify page.',
  [ErrorCode.DesignLimit]: `The team has published ${LIMITS.designsPerTeam} designs, the most it can. Delete one under Signing first.`,
  [ErrorCode.DesignNotFound]: 'This design is no longer published.',
  [ErrorCode.StorageUnavailable]:
    'The design could not be stored right now. Try again in a minute.',
}

/** A sentence for a failed directory call. */
export function directoryMessage(error: unknown): string {
  if (!(error instanceof DirectoryError)) return 'Something went wrong. Please try again.'
  if (error.code === ErrorCode.CheckTooSoon) {
    const wait = error.retryAfter ?? Math.ceil(LIMITS.domainCheckIntervalMs / 1000)
    return `Checked a moment ago. Try again in ${plural(wait, 'second')}.`
  }
  return messages[error.code] ?? 'Something went wrong. Please try again.'
}

export function directoryCode(error: unknown): string | null {
  return error instanceof DirectoryError ? error.code : null
}
