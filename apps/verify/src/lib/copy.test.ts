import { describe, expect, it } from 'vitest'
import { describeVerdict } from './copy.ts'
import type { Verdict } from './verdict.ts'

const day = (value: number) => `day ${value}`

const ALL: Verdict[] = [
  { status: 'verified' },
  { status: 'unconfirmed', reason: 'not_configured' },
  { status: 'unconfirmed', reason: 'unreachable' },
  { status: 'unconfirmed', reason: 'invalid' },
  { status: 'expired', expiredOn: 5, revocationUnknown: null },
  { status: 'expired', expiredOn: 5, revocationUnknown: 'unreachable' },
  { status: 'revoked' },
  { status: 'untrusted', reason: 'key_compromised', since: 7 },
  { status: 'untrusted', reason: 'key_retired', since: 7 },
  { status: 'not_registered' },
  { status: 'sample' },
  { status: 'unavailable', reason: 'offline' },
  { status: 'unavailable', reason: 'busy' },
  { status: 'unavailable', reason: 'directory' },
  { status: 'unavailable', reason: 'not_configured' },
  { status: 'invalid', reason: 'link', code: 'url_malformed' },
  { status: 'invalid', reason: 'record', code: 'cbor_truncated' },
  { status: 'invalid', reason: 'signature', code: 'signature_invalid' },
  { status: 'key_reported', since: 9, expiredOn: null, revocationUnknown: null },
  { status: 'key_reported', since: 9, expiredOn: 5, revocationUnknown: 'stale' },
  { status: 'unconfirmed', reason: 'stale' },
  { status: 'verified', keyRetired: { on: 11, reason: 'member_left' } },
]

describe('describeVerdict', () => {
  it('gives every verdict a title and text', () => {
    for (const verdict of ALL) {
      const copy = describeVerdict(verdict, day)
      expect(copy.title.length).toBeGreaterThan(0)
      expect(copy.body.length).toBeGreaterThan(0)
    }
  })

  it('is green only for verified certificates', () => {
    const green = ALL.filter((verdict) => describeVerdict(verdict, day).tone === 'good')
    expect(green.map((verdict) => verdict.status)).toEqual(['verified', 'verified'])
  })

  it('warns, never reassures, when the key was reported compromised later', () => {
    const plain = describeVerdict(ALL[18]!, day)
    expect(plain.tone).toBe('warn')
    expect(plain.body).toBe(
      'This signing key was later reported compromised. Certificates it signed can’t be fully trusted, even ones dated earlier.',
    )
    expect(plain.note).toContain('day 9')
    expect(plain.title + plain.body + plain.note).not.toMatch(/verified|not been revoked/i)
    const both = describeVerdict(ALL[19]!, day).note
    expect(both).toContain('expired on day 5')
    expect(both).toMatch(/older than one this browser has already seen/)
  })

  it('says why the directory retired the key, and that older certificates still count', () => {
    expect(describeVerdict(ALL[21]!, day).note).toBe(
      'The person who signed it left the issuer’s team on day 11. Certificates signed before then still count.',
    )
    expect(
      describeVerdict({ status: 'verified', keyRetired: { on: 3, reason: 'team_deleted' } }, day)
        .note,
    ).toMatch(/^The issuer’s team was deleted on day 3\./)
    expect(describeVerdict({ status: 'verified' }, day).note).toBeUndefined()
  })

  it('names the dates and the missing revocation check', () => {
    expect(describeVerdict(ALL[4]!, day).body).toContain('day 5')
    expect(describeVerdict(ALL[4]!, day).note).toBeUndefined()
    expect(describeVerdict(ALL[5]!, day).note).toMatch(/revoked/)
    expect(describeVerdict(ALL[7]!, day).body).toContain('day 7')
    for (const verdict of ALL.slice(1, 4)) {
      expect(describeVerdict(verdict, day).body + describeVerdict(verdict, day).note).not.toMatch(
        /not been revoked/,
      )
    }
  })

  it('offers a retry only when trying again can help', () => {
    expect(describeVerdict({ status: 'unavailable', reason: 'offline' }, day).retry).toBe(true)
    expect(
      describeVerdict({ status: 'unavailable', reason: 'not_configured' }, day).retry,
    ).toBeUndefined()
    expect(describeVerdict({ status: 'verified' }, day).retry).toBeUndefined()
    expect(describeVerdict({ status: 'unconfirmed', reason: 'stale' }, day).retry).toBe(true)
    expect(describeVerdict({ status: 'unconfirmed', reason: 'invalid' }, day).retry).toBe(false)
  })
})
