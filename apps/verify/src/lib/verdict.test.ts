import { describe, expect, it } from 'vitest'
import { TODAY, keyInfo, record } from '@/test/fixtures.ts'
import {
  invalidReason,
  isSignedByIssuer,
  resolveVerdict,
  type LookupFact,
  type RevocationFact,
  type VerdictFacts,
} from './verdict.ts'

const found: LookupFact = { kind: 'found', key: keyInfo() }
const clear: RevocationFact = { kind: 'checked', revoked: false }

function facts(overrides: Partial<VerdictFacts> = {}): VerdictFacts {
  return {
    parse: { ok: true, record: record() },
    lookup: found,
    signature: { ok: true },
    revocations: clear,
    today: TODAY,
    ...overrides,
  }
}

describe('resolveVerdict', () => {
  it('verifies a signed, current, unrevoked certificate', () => {
    expect(resolveVerdict(facts())).toEqual({ status: 'verified' })
  })

  it('sorts unreadable links into families', () => {
    expect(resolveVerdict(facts({ parse: { ok: false, code: 'url_malformed' } }))).toEqual({
      status: 'invalid',
      reason: 'link',
      code: 'url_malformed',
    })
    expect(invalidReason('base64url_invalid')).toBe('link')
    expect(invalidReason('cbor_truncated')).toBe('record')
    expect(invalidReason('record_unknown_key')).toBe('record')
    expect(invalidReason('key_id_mismatch')).toBe('signature')
    expect(invalidReason('signature_bad_length')).toBe('signature')
  })

  it('shows samples as samples whatever the key lookup says', () => {
    const sample = { ok: true as const, record: record({ sample: true }) }
    for (const lookup of [found, { kind: 'unknown' } as const, { kind: 'skipped' } as const]) {
      expect(resolveVerdict(facts({ parse: sample, lookup })).status).toBe('sample')
    }
    expect(
      resolveVerdict(facts({ parse: sample, signature: { ok: false, code: 'signature_invalid' } })),
    ).toEqual({ status: 'sample' })
  })

  it('never claims anything when the directory cannot be asked', () => {
    for (const reason of ['offline', 'directory', 'busy', 'not_configured'] as const) {
      expect(
        resolveVerdict(facts({ lookup: { kind: 'unreachable', reason }, signature: null })),
      ).toEqual({ status: 'unavailable', reason })
    }
  })

  it('does not show certificates of unknown keys as valid', () => {
    expect(resolveVerdict(facts({ lookup: { kind: 'unknown' }, signature: null }))).toEqual({
      status: 'not_registered',
    })
  })

  it('rejects bad signatures, even when the list says nothing', () => {
    expect(resolveVerdict(facts({ signature: { ok: false, code: 'signature_invalid' } }))).toEqual({
      status: 'invalid',
      reason: 'signature',
      code: 'signature_invalid',
    })
    expect(resolveVerdict(facts({ signature: null })).status).toBe('invalid')
  })

  it('distrusts certificates issued on or after the compromise day', () => {
    const issuedOn = TODAY - 10
    const compromised = (from: number): LookupFact => ({
      kind: 'found',
      key: keyInfo({ status: 'compromised', compromisedFrom: from }),
    })
    const at = (from: number) =>
      resolveVerdict(
        facts({ parse: { ok: true, record: record({ issuedOn }) }, lookup: compromised(from) }),
      )
    expect(at(issuedOn)).toEqual({
      status: 'untrusted',
      reason: 'key_compromised',
      since: issuedOn,
    })
    expect(at(issuedOn - 1).status).toBe('untrusted')
    expect(at(issuedOn + 1).status).toBe('key_reported')
  })

  it('never verifies a certificate from a key reported compromised later (ADR 020)', () => {
    const issuedOn = TODAY - 10
    const lookup: LookupFact = {
      kind: 'found',
      key: keyInfo({ status: 'compromised', compromisedFrom: TODAY - 2 }),
    }
    const parse = { ok: true as const, record: record({ issuedOn }) }
    expect(resolveVerdict(facts({ parse, lookup }))).toEqual({
      status: 'key_reported',
      since: TODAY - 2,
      expiredOn: null,
      revocationUnknown: null,
    })
    const expired = { ok: true as const, record: record({ issuedOn, expiresOn: TODAY - 1 }) }
    const unknown: RevocationFact = { kind: 'unavailable', reason: 'stale' }
    expect(resolveVerdict(facts({ parse: expired, lookup, revocations: unknown }))).toEqual({
      status: 'key_reported',
      since: TODAY - 2,
      expiredOn: TODAY - 1,
      revocationUnknown: 'stale',
    })
    // A retired key that was compromised later keeps its compromise day.
    const both: LookupFact = {
      kind: 'found',
      key: keyInfo({ status: 'compromised', retiredOn: TODAY - 5, compromisedFrom: TODAY - 2 }),
    }
    expect(resolveVerdict(facts({ parse, lookup: both })).status).toBe('key_reported')
    expect(
      resolveVerdict(facts({ parse, lookup, revocations: { kind: 'checked', revoked: true } })),
    ).toEqual({ status: 'revoked' })
  })

  it('distrusts certificates issued after the key retired', () => {
    const issuedOn = TODAY - 10
    const retired = (on: number) =>
      resolveVerdict(
        facts({
          parse: { ok: true, record: record({ issuedOn }) },
          lookup: { kind: 'found', key: keyInfo({ status: 'retired', retiredOn: on }) },
        }),
      )
    expect(retired(issuedOn)).toEqual({ status: 'verified' })
    const auto = resolveVerdict(
      facts({
        parse: { ok: true, record: record({ issuedOn }) },
        lookup: {
          kind: 'found',
          key: keyInfo({ status: 'retired', retiredOn: issuedOn, retiredReason: 'member_left' }),
        },
      }),
    )
    expect(auto).toEqual({
      status: 'verified',
      keyRetired: { on: issuedOn, reason: 'member_left' },
    })
    expect(retired(issuedOn - 1)).toEqual({
      status: 'untrusted',
      reason: 'key_retired',
      since: issuedOn - 1,
    })
  })

  it('shows revoked certificates as revoked, also when expired', () => {
    const revoked: RevocationFact = { kind: 'checked', revoked: true }
    expect(resolveVerdict(facts({ revocations: revoked }))).toEqual({ status: 'revoked' })
    const expired = { ok: true as const, record: record({ expiresOn: TODAY - 1 }) }
    expect(resolveVerdict(facts({ parse: expired, revocations: revoked }))).toEqual({
      status: 'revoked',
    })
  })

  it('expires the day after the expiry date', () => {
    const on = (expiresOn: number) =>
      resolveVerdict(facts({ parse: { ok: true, record: record({ expiresOn }) } }))
    expect(on(TODAY)).toEqual({ status: 'verified' })
    expect(on(TODAY - 1)).toEqual({
      status: 'expired',
      expiredOn: TODAY - 1,
      revocationUnknown: null,
    })
  })

  it('never says "not revoked" without a checked list', () => {
    for (const reason of ['not_configured', 'unreachable', 'invalid', 'stale'] as const) {
      const revocations: RevocationFact = { kind: 'unavailable', reason }
      expect(resolveVerdict(facts({ revocations }))).toEqual({ status: 'unconfirmed', reason })
      const expired = { ok: true as const, record: record({ expiresOn: TODAY - 3 }) }
      expect(resolveVerdict(facts({ parse: expired, revocations }))).toMatchObject({
        status: 'expired',
        revocationUnknown: reason,
      })
    }
  })

  it('follows the documented priority order', () => {
    const all = facts({
      parse: { ok: true, record: record({ expiresOn: TODAY - 1, issuedOn: TODAY - 5 }) },
      lookup: { kind: 'found', key: keyInfo({ compromisedFrom: TODAY - 9 }) },
      revocations: { kind: 'checked', revoked: true },
    })
    expect(resolveVerdict(all).status).toBe('untrusted')
    expect(
      resolveVerdict({ ...all, signature: { ok: false, code: 'signature_invalid' } }).status,
    ).toBe('invalid')
    expect(resolveVerdict({ ...all, lookup: { kind: 'unknown' } }).status).toBe('not_registered')
    expect(
      resolveVerdict({ ...all, lookup: { kind: 'unreachable', reason: 'offline' } }).status,
    ).toBe('unavailable')
    expect(resolveVerdict({ ...all, lookup: found }).status).toBe('revoked')
    const reported: LookupFact = { kind: 'found', key: keyInfo({ compromisedFrom: TODAY - 1 }) }
    expect(resolveVerdict({ ...all, lookup: reported }).status).toBe('revoked')
    expect(resolveVerdict({ ...all, lookup: reported, revocations: clear }).status).toBe(
      'key_reported',
    )
    expect(resolveVerdict({ ...all, lookup: found, revocations: clear }).status).toBe('expired')
  })

  it('treats only issuer-signed verdicts as showing a picture', () => {
    expect(isSignedByIssuer({ status: 'verified' })).toBe(true)
    expect(isSignedByIssuer({ status: 'revoked' })).toBe(true)
    expect(
      isSignedByIssuer({
        status: 'key_reported',
        since: 1,
        expiredOn: null,
        revocationUnknown: null,
      }),
    ).toBe(true)
    expect(isSignedByIssuer({ status: 'sample' })).toBe(false)
    expect(isSignedByIssuer({ status: 'not_registered' })).toBe(false)
    expect(isSignedByIssuer({ status: 'untrusted', reason: 'key_retired', since: 1 })).toBe(false)
  })
})
