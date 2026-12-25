import { describe, expect, it } from 'vitest'
import { toHex } from './bytes.ts'
import { decodeCbor } from './cbor.ts'
import { createRecord } from './create.ts'
import { RecordError } from './errors.ts'
import { counterRandom, fixed, keyId, sampleRecord } from './test-fixtures.ts'
import { decodeRecord, encodeRecord, type CertificateRecord } from './record.ts'

const roundTrip = (record: CertificateRecord) => {
  const decoded = decodeRecord(encodeRecord(record))
  if (!decoded.ok) throw new Error(decoded.message)
  return decoded.value
}

const codeOf = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    if (error instanceof RecordError) return error.code
    throw error
  }
  return 'ok'
}

describe('record encoding', () => {
  it('round-trips a minimal record', () => {
    expect(roundTrip(sampleRecord())).toEqual(sampleRecord())
  })

  it('round-trips every optional key', () => {
    const record = sampleRecord({
      recipient: { kind: 'hashed', nameHash: fixed('h', 16), salt: fixed('s', 8) },
      fields: { grade: 'A', ['__proto__']: 'kept as data', हिंदी: 'मान' },
      expiresOn: 21000,
      designHash: fixed('d', 16),
      sample: true,
    })
    const decoded = roundTrip(record)
    expect(decoded).toEqual(record)
    expect(Object.keys(decoded.fields)).toContain('__proto__')
  })

  it('omits empty fields and a false sample flag', () => {
    const map = decodeCbor(encodeRecord(sampleRecord())) as Map<string, unknown>
    expect([...map.keys()]).toEqual(['k', 'n', 'p', 't', 'v', 'id'])
  })

  it('writes keys in canonical order', () => {
    const record = sampleRecord({
      fields: { b: '2', a: '1' },
      expiresOn: 30000,
      designHash: fixed('d', 16),
      sample: true,
    })
    const map = decodeCbor(encodeRecord(record)) as Map<string, unknown>
    expect([...map.keys()]).toEqual(['d', 'f', 'k', 'n', 'p', 't', 'v', 'x', 'z', 'id'])
  })

  it.each<[string, Partial<CertificateRecord>, string]>([
    ['short id', { id: fixed('id', 15) }, 'record_invalid_length'],
    ['short key id', { keyId: keyId.subarray(0, 7) }, 'record_invalid_length'],
    ['empty project', { project: '' }, 'record_invalid_field'],
    ['empty name', { recipient: { kind: 'name', name: '' } }, 'record_invalid_field'],
    ['negative day', { issuedOn: -1 }, 'record_invalid_field'],
    ['fractional day', { issuedOn: 1.5 }, 'record_invalid_field'],
    ['expiry before issue', { expiresOn: 20787 }, 'record_expiry_before_issue'],
    ['lone surrogate', { project: 'bad \ud800' }, 'cbor_invalid_utf8'],
    ['version 2', { version: 2 as 1 }, 'record_unsupported_version'],
  ])('refuses to encode a record with %s', (_, overrides, code) => {
    expect(codeOf(() => encodeRecord(sampleRecord(overrides)))).toBe(code)
  })

  it('reports decode failures as results', () => {
    const result = decodeRecord(Uint8Array.of(0xa0))
    expect(result).toMatchObject({ ok: false, code: 'record_missing_field' })
  })
})

describe('createRecord', () => {
  it('fills ID, dates and privacy hash', () => {
    const record = createRecord(
      {
        keyId,
        project: 'Workshop',
        recipientName: 'Ada Lovelace',
        hideName: true,
        fields: { grade: 'A' },
        issuedOn: new Date('2026-12-01T23:59:59Z'),
        expiresOn: new Date('2027-12-01T00:00:00Z'),
      },
      { random: counterRandom() },
    )
    expect(record.issuedOn).toBe(20788)
    expect(record.expiresOn).toBe(21153)
    expect(record.id).toEqual(fixed('random:0', 16))
    expect(record.recipient.kind).toBe('hashed')
    expect(record.sample).toBe(false)
  })

  it('uses the current date and crypto random by default', () => {
    const a = createRecord({ keyId, project: 'P', recipientName: 'N' })
    const b = createRecord({ keyId, project: 'P', recipientName: 'N' })
    expect(toHex(a.id)).not.toBe(toHex(b.id))
    expect(a.issuedOn).toBe(Math.floor(Date.now() / 86_400_000))
  })

  it('throws on invalid input', () => {
    expect(() => createRecord({ keyId, project: '', recipientName: 'N' })).toThrow(RecordError)
  })
})
