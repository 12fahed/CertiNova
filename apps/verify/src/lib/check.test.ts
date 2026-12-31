import { describe, expect, it } from 'vitest'
import { base64UrlEncode } from '@certinova/record'
import {
  ISSUER_KEY_ID,
  TODAY,
  fakeDirectory,
  keyInfo,
  otherDirectory,
  directorySigner,
  signed,
  stranger,
} from '@/test/fixtures.ts'
import { checkCertificate, type CheckDeps } from './check.ts'
import { createSequenceStore } from './revocation-sequences.ts'

const pinned = [directorySigner.publicKey]

function deps(directory: CheckDeps['directory'], keys = pinned): CheckDeps {
  return { directory, directoryKeys: keys, today: TODAY }
}

describe('checkCertificate', () => {
  it('verifies a certificate and returns the record and issuer', async () => {
    const { fragment, record } = await signed()
    const { directory, requests } = fakeDirectory()
    const result = await checkCertificate(`https://verify.example/#${fragment}`, deps(directory))
    expect(result.verdict).toEqual({ status: 'verified' })
    expect(result.record).toEqual(record)
    expect(result.keyId).toBe(ISSUER_KEY_ID)
    expect(result.key?.issuer.name).toBe('Babbage Institute')
    // Only the key ID goes to the directory, never the fragment.
    expect(requests.sort()).toEqual([`key ${ISSUER_KEY_ID}`, `revocations ${ISSUER_KEY_ID}`])
  })

  it('finds the certificate on the signed revocation list', async () => {
    const { fragment, record } = await signed()
    const { directory } = fakeDirectory({ revoked: [record.id] })
    expect((await checkCertificate(fragment, deps(directory))).verdict).toEqual({
      status: 'revoked',
    })
  })

  it('refuses lists not signed by the pinned key', async () => {
    const { fragment } = await signed()
    const { directory } = fakeDirectory({ listSigner: otherDirectory })
    expect((await checkCertificate(fragment, deps(directory))).verdict).toEqual({
      status: 'unconfirmed',
      reason: 'invalid',
    })
  })

  it('says revocations were not checked without a pinned key', async () => {
    const { fragment } = await signed()
    const { directory, requests } = fakeDirectory()
    expect((await checkCertificate(fragment, deps(directory, []))).verdict).toEqual({
      status: 'unconfirmed',
      reason: 'not_configured',
    })
    expect(requests).toEqual([`key ${ISSUER_KEY_ID}`])
  })

  it('says revocations were not checked when only the list fails', async () => {
    const { fragment } = await signed()
    const { directory } = fakeDirectory({ failLists: true })
    expect((await checkCertificate(fragment, deps(directory))).verdict).toEqual({
      status: 'unconfirmed',
      reason: 'unreachable',
    })
  })

  it('reports an unreachable directory, not an invalid certificate', async () => {
    const { fragment } = await signed()
    const offline = await checkCertificate(fragment, deps(fakeDirectory({ fail: 0 }).directory))
    expect(offline.verdict).toEqual({ status: 'unavailable', reason: 'offline' })
    const busy = await checkCertificate(fragment, deps(fakeDirectory({ fail: 429 }).directory))
    expect(busy.verdict).toEqual({ status: 'unavailable', reason: 'busy' })
    const broken = await checkCertificate(fragment, deps(fakeDirectory({ fail: 502 }).directory))
    expect(broken.verdict).toEqual({ status: 'unavailable', reason: 'directory' })
    const none = await checkCertificate(fragment, deps(null))
    expect(none.verdict).toEqual({ status: 'unavailable', reason: 'not_configured' })
  })

  it('does not trust unknown keys', async () => {
    const { fragment, record } = await signed({}, stranger)
    const result = await checkCertificate(fragment, deps(fakeDirectory().directory))
    expect(result.verdict).toEqual({ status: 'not_registered' })
    expect(result.record).toEqual(record)
    expect(result.key).toBeNull()
  })

  it('rejects changed details', async () => {
    const { fragment: real } = await signed()
    const { fragment: changed } = await signed({ recipient: { kind: 'name', name: 'Eve' } })
    // The changed record with the original signature.
    const tampered = `${changed.split('.')[0]}.${real.split('.')[1]}`
    expect((await checkCertificate(tampered, deps(fakeDirectory().directory))).verdict).toEqual({
      status: 'invalid',
      reason: 'signature',
      code: 'signature_invalid',
    })
  })

  it('rejects a key whose bytes do not match its ID', async () => {
    const { fragment } = await signed()
    const wrong = keyInfo({ publicKey: base64UrlEncode(stranger.publicKey) })
    const { directory } = fakeDirectory({ keys: [wrong] })
    expect((await checkCertificate(fragment, deps(directory))).verdict).toMatchObject({
      status: 'invalid',
      code: 'key_id_mismatch',
    })
  })

  it('explains broken links without asking the directory', async () => {
    const { directory, requests } = fakeDirectory()
    expect(
      (await checkCertificate('https://verify.example/#abc', deps(directory))).verdict,
    ).toEqual({
      status: 'invalid',
      reason: 'link',
      code: 'url_malformed',
    })
    expect((await checkCertificate('#ab=.cd', deps(directory))).verdict).toMatchObject({
      reason: 'link',
      code: 'base64url_invalid',
    })
    expect((await checkCertificate('AAAA.AAAA', deps(directory))).verdict).toMatchObject({
      reason: 'record',
    })
    expect(requests).toEqual([])
  })

  it('shows samples without asking the directory', async () => {
    const { fragment } = await signed({ sample: true }, stranger)
    const { directory, requests } = fakeDirectory()
    expect((await checkCertificate(fragment, deps(directory))).verdict).toEqual({
      status: 'sample',
    })
    expect(requests).toEqual([])
  })

  it('applies key status and expiry', async () => {
    const { fragment } = await signed({ issuedOn: TODAY - 10, expiresOn: TODAY - 2 })
    const expired = await checkCertificate(fragment, deps(fakeDirectory().directory))
    expect(expired.verdict).toEqual({
      status: 'expired',
      expiredOn: TODAY - 2,
      revocationUnknown: null,
    })
    const compromised = fakeDirectory({
      keys: [keyInfo({ status: 'compromised', compromisedFrom: TODAY - 20 })],
    })
    expect((await checkCertificate(fragment, deps(compromised.directory))).verdict).toEqual({
      status: 'untrusted',
      reason: 'key_compromised',
      since: TODAY - 20,
    })
  })

  it('warns about a key reported compromised after the certificate’s date', async () => {
    const { fragment } = await signed({ issuedOn: TODAY - 10 })
    const reported = fakeDirectory({
      keys: [keyInfo({ status: 'compromised', compromisedFrom: TODAY - 2 })],
    })
    expect((await checkCertificate(fragment, deps(reported.directory))).verdict).toEqual({
      status: 'key_reported',
      since: TODAY - 2,
      expiredOn: null,
      revocationUnknown: null,
    })
  })

  it('refuses a revocation list older than one already accepted', async () => {
    const { fragment } = await signed()
    const sequences = createSequenceStore(null)
    const check = (sequence: number) =>
      checkCertificate(fragment, { ...deps(fakeDirectory({ sequence }).directory), sequences })
    expect((await check(5)).verdict).toEqual({ status: 'verified' })
    expect(sequences.highest(ISSUER_KEY_ID)).toBe(5)
    expect((await check(3)).verdict).toEqual({ status: 'unconfirmed', reason: 'stale' })
    expect(sequences.highest(ISSUER_KEY_ID)).toBe(5)
    expect((await check(5)).verdict).toEqual({ status: 'verified' })
    expect((await check(6)).verdict).toEqual({ status: 'verified' })
    expect(sequences.highest(ISSUER_KEY_ID)).toBe(6)
  })

  it('does not remember lists that fail their signature check', async () => {
    const { fragment } = await signed()
    const sequences = createSequenceStore(null)
    const forged = fakeDirectory({ sequence: 99, listSigner: otherDirectory })
    await checkCertificate(fragment, { ...deps(forged.directory), sequences })
    expect(sequences.highest(ISSUER_KEY_ID)).toBeNull()
  })
})
