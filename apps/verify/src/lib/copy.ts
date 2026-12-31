import type { RetireReason } from '@certinova/directory-client'
import type { RevocationUnavailable, Verdict } from './verdict.ts'

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral'

export interface VerdictCopy {
  readonly tone: Tone
  readonly title: string
  readonly body: string
  /** A second line, e.g. that revocation could not be checked. */
  readonly note?: string
  /** Offer "Try again": the check may work later. */
  readonly retry?: boolean
}

const REVOCATION_UNKNOWN: Record<RevocationUnavailable, string> = {
  not_configured:
    'This page can’t check revocations, so the issuer may have revoked it since. Ask the issuer if in doubt.',
  unreachable: 'The revocation list could not be loaded, so we can’t tell whether it was revoked.',
  invalid:
    'The revocation list failed its security check, so we can’t tell whether it was revoked.',
  stale:
    'The revocation list we received is older than one this browser has already seen, so we can’t tell whether it was revoked. Try again later.',
}

const RETIRED_NOTE: Record<RetireReason, string> = {
  team_deleted: 'The issuer’s team was deleted on',
  member_left: 'The person who signed it left the issuer’s team on',
}

/** The warning for certificates from a key reported compromised later (ADR 020). */
export const KEY_REPORTED_BODY =
  'This signing key was later reported compromised. Certificates it signed can’t be fully trusted, even ones dated earlier.'

/** Title and text for each verdict. `day` formats a day number for people. */
export function describeVerdict(verdict: Verdict, day: (value: number) => string): VerdictCopy {
  switch (verdict.status) {
    case 'verified':
      return {
        tone: 'good',
        title: 'Certificate verified',
        body: 'The signature is valid and it has not been revoked.',
        ...(verdict.keyRetired && {
          note: `${RETIRED_NOTE[verdict.keyRetired.reason]} ${day(verdict.keyRetired.on)}. Certificates signed before then still count.`,
        }),
      }
    case 'unconfirmed':
      return {
        tone: 'warn',
        title: 'Signature valid, revocation not checked',
        body: 'The issuer signed these details and they have not been changed.',
        note: REVOCATION_UNKNOWN[verdict.reason],
        retry: verdict.reason === 'unreachable' || verdict.reason === 'stale',
      }
    case 'key_reported':
      return {
        tone: 'warn',
        title: 'Signing key reported compromised',
        body: KEY_REPORTED_BODY,
        note: [
          `The issuer reported it compromised from ${day(verdict.since)}. This certificate is dated earlier, but whoever held the key could choose any date.`,
          verdict.expiredOn !== null && `It also expired on ${day(verdict.expiredOn)}.`,
          verdict.revocationUnknown && REVOCATION_UNKNOWN[verdict.revocationUnknown],
        ]
          .filter(Boolean)
          .join(' '),
      }
    case 'expired':
      return {
        tone: 'warn',
        title: 'Certificate expired',
        body: `The signature is valid, but this certificate expired on ${day(verdict.expiredOn)}.`,
        ...(verdict.revocationUnknown && { note: REVOCATION_UNKNOWN[verdict.revocationUnknown] }),
      }
    case 'revoked':
      return {
        tone: 'bad',
        title: 'Certificate revoked',
        body: 'The issuer revoked this certificate. The signature is genuine, but the certificate is no longer valid.',
      }
    case 'untrusted':
      return verdict.reason === 'key_compromised'
        ? {
            tone: 'bad',
            title: 'Signing key compromised',
            body: `The issuer reported that this signing key was compromised from ${day(verdict.since)}. Certificates it signed on or after that day can’t be trusted.`,
          }
        : {
            tone: 'bad',
            title: 'Signed after the key was retired',
            body: `The issuer stopped using this signing key on ${day(verdict.since)}, before this certificate’s issue date. It can’t be trusted.`,
          }
    case 'not_registered':
      return {
        tone: 'warn',
        title: 'Issuer not registered, cannot be checked',
        body: 'This certificate was signed with a key that is not in the CertiNova directory, so nobody can confirm who issued it. Don’t treat it as valid.',
      }
    case 'sample':
      return {
        tone: 'info',
        title: 'This is a sample, not a real certificate',
        body: 'It was made to test a design. Its details may be made up and it proves nothing.',
      }
    case 'unavailable':
      return unavailableCopy(verdict.reason)
    case 'invalid':
      return invalidCopy(verdict.reason)
  }
}

function unavailableCopy(
  reason: Extract<Verdict, { status: 'unavailable' }>['reason'],
): VerdictCopy {
  const notInvalid = 'This doesn’t mean the certificate is invalid.'
  switch (reason) {
    case 'offline':
      return {
        tone: 'neutral',
        title: 'Can’t check right now',
        body: `You seem to be offline, or the CertiNova directory can’t be reached. ${notInvalid}`,
        retry: true,
      }
    case 'busy':
      return {
        tone: 'neutral',
        title: 'Too many checks',
        body: `Too many checks came from this network. Wait a minute and try again. ${notInvalid}`,
        retry: true,
      }
    case 'directory':
      return {
        tone: 'neutral',
        title: 'Can’t check right now',
        body: `The CertiNova directory had a problem. ${notInvalid}`,
        retry: true,
      }
    case 'not_configured':
      return {
        tone: 'neutral',
        title: 'This page can’t check certificates',
        body: 'It was built without the address of the CertiNova directory.',
      }
  }
}

function invalidCopy(reason: Extract<Verdict, { status: 'invalid' }>['reason']): VerdictCopy {
  switch (reason) {
    case 'link':
      return {
        tone: 'bad',
        title: 'This link is broken',
        body: 'Part of the link is missing or changed. Copy the whole link again, or scan the QR code on the certificate.',
      }
    case 'record':
      return {
        tone: 'bad',
        title: 'Certificate details can’t be read',
        body: 'The link does not hold a valid CertiNova certificate. It may be damaged, or made by another tool.',
      }
    case 'signature':
      return {
        tone: 'bad',
        title: 'Certificate not valid',
        body: 'The signature does not match. The details were changed after they were signed, or someone else signed them. Don’t trust this certificate.',
      }
  }
}
