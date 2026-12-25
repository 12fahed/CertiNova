import { describe, expect, it } from 'vitest'
import { RecordError } from './errors.ts'
import { keyId, sampleRecord, signer } from './test-fixtures.ts'
import { signRecord } from './sign.ts'
import {
  URL_MAX_BYTES,
  URL_WARN_BYTES,
  buildVerifyUrl,
  checkUrlSize,
  parseVerifyUrl,
  verifyRecordUrl,
} from './url.ts'
import { bytesEqual } from './bytes.ts'

const signed = await signRecord(sampleRecord(), signer)
const resolve = (id: Uint8Array) => (bytesEqual(id, keyId) ? signer.publicKey : undefined)

describe('verify URL', () => {
  it('builds origin/#record.signature', () => {
    const url = buildVerifyUrl('https://verify.example', signed)
    expect(url).toMatch(/^https:\/\/verify\.example\/#[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    expect(buildVerifyUrl('https://Verify.Example/', signed)).toBe(url)
    expect(buildVerifyUrl('http://localhost:5173', signed)).toMatch(/^http:\/\/localhost:5173\/#/)
  })

  it.each([
    'verify.example',
    'ftp://verify.example',
    'https://verify.example/path',
    'https://verify.example/?q=1',
    'https://verify.example/#x',
    'https://user@verify.example',
  ])('rejects origin %j', (origin) => {
    expect(() => buildVerifyUrl(origin, signed)).toThrow(RecordError)
  })

  it('parses a full URL, a #fragment and a bare fragment', () => {
    const url = buildVerifyUrl('https://verify.example', signed)
    const fragment = url.slice(url.indexOf('#') + 1)
    for (const input of [url, `#${fragment}`, fragment, `  ${url}\n`]) {
      expect(parseVerifyUrl(input)).toEqual({
        ok: true,
        value: { cbor: signed.cbor, signature: signed.signature },
      })
    }
  })

  it.each([
    ['https://verify.example/', 'url_malformed'],
    ['https://verify.example/#', 'url_malformed'],
    ['#abc', 'url_malformed'],
    ['#.abc', 'url_malformed'],
    ['#ab=.cd', 'base64url_invalid'],
  ])('rejects %j', (input, code) => {
    expect(parseVerifyUrl(input)).toMatchObject({ ok: false, code })
  })

  it('verifies end to end with a key resolver', async () => {
    const url = buildVerifyUrl('https://verify.example', signed)
    expect(await verifyRecordUrl(url, resolve)).toEqual({ ok: true, value: sampleRecord() })
    expect(await verifyRecordUrl(url, async () => undefined)).toMatchObject({ code: 'unknown_key' })
  })

  it('classifies URL size by byte length', () => {
    expect(URL_WARN_BYTES).toBe(700)
    expect(URL_MAX_BYTES).toBe(1200)
    expect(checkUrlSize('x'.repeat(700))).toBe('ok')
    expect(checkUrlSize('x'.repeat(701))).toBe('warn')
    expect(checkUrlSize('x'.repeat(1200))).toBe('warn')
    expect(checkUrlSize('x'.repeat(1201))).toBe('block')
    expect(checkUrlSize('é'.repeat(351))).toBe('warn')
  })
})
