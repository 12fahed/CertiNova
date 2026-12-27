import {
  computeDesignHash,
  createSeedSigner,
  decodeRecord,
  deriveKeyId,
  matchesName,
  parseVerifyUrl,
  verifySignedRecord,
} from '@certinova/render/record'
import { describe, expect, it } from 'vitest'
import type { GenerateJob } from './job.ts'
import { checkVerifyUrlSizes, createRecordIssuer, sampleKeyProvider } from './records.ts'
import { testDesign, testRows } from './testing.ts'

const ORIGIN = 'https://verify.example'
const signer = createSeedSigner(new Uint8Array(32).fill(7))
const issueDate = new Date(Date.UTC(2027, 2, 28, 15))

function job(patch: Partial<GenerateJob> = {}): GenerateJob {
  return {
    kind: 'verifiable',
    design: testDesign(),
    rows: testRows(2),
    format: { type: 'pdf-zip' },
    projectTitle: 'Spring Hackathon',
    issueDate,
    ...patch,
  }
}

describe('records', () => {
  it('plain rows have none and print no short ID', async () => {
    const issuer = createRecordIssuer(job({ kind: 'plain' }), { origin: ORIGIN })
    const [row] = testRows(1)
    expect(await issuer.issue(row!)).toBeNull()
    expect(issuer.system(null)).toEqual({ shortId: '', issueDate, expiryDate: null })
  })

  it('verifiable rows are signed and verify with the issuer key', async () => {
    const expiry = new Date(Date.UTC(2028, 2, 28))
    const hash = computeDesignHash(new Uint8Array([1, 2, 3]))
    const issuer = createRecordIssuer(job({ expiryDate: expiry, designHash: hash }), {
      origin: ORIGIN,
      signer,
    })
    const issued = (await issuer.issue({ number: 1, values: { name: 'Ada', course: 'Math' } }))!
    const verified = verifySignedRecord(issued.cbor, issued.signature, signer.publicKey)
    expect(verified.ok).toBe(true)
    const record = verified.ok ? verified.value : null
    expect(record).toMatchObject({
      keyId: deriveKeyId(signer.publicKey),
      recipient: { kind: 'name', name: 'Ada' },
      project: 'Spring Hackathon',
      fields: { course: 'Math' },
      sample: false,
      designHash: hash,
    })
    expect(issued.url.startsWith(`${ORIGIN}/#`)).toBe(true)
    expect(parseVerifyUrl(issued.url)).toEqual({
      ok: true,
      value: { cbor: issued.cbor, signature: issued.signature },
    })
    expect(issuer.system(issued)).toEqual({
      shortId: issued.shortId,
      issueDate: new Date(Date.UTC(2027, 2, 28)),
      expiryDate: expiry,
    })
    expect(issued.urlSize).toBe('ok')
  })

  it('gives every row a new ID', async () => {
    const issuer = createRecordIssuer(job(), { origin: ORIGIN, signer })
    const [a, b] = testRows(2)
    const first = (await issuer.issue(a!))!
    const second = (await issuer.issue(b!))!
    expect(first.shortId).not.toBe(second.shortId)
  })

  it('stores a salted hash in privacy mode', async () => {
    const issuer = createRecordIssuer(job({ privacyMode: true }), { origin: ORIGIN, signer })
    const issued = (await issuer.issue({ number: 1, values: { name: 'Ada' } }))!
    expect(issued.record.recipient.kind).toBe('hashed')
    expect(matchesName(issued.record, ' ada ')).toBe(true)
  })

  it('test exports carry the sample flag and a throwaway key', async () => {
    const sampleSigner = await sampleKeyProvider().signer()
    const other = await sampleKeyProvider().signer()
    expect(sampleSigner.publicKey).not.toEqual(other.publicKey)
    const issuer = createRecordIssuer(job({ kind: 'sample' }), {
      origin: ORIGIN,
      signer: sampleSigner,
    })
    const issued = (await issuer.issue({ number: 1, values: { name: 'Ada' } }))!
    expect(issued.record.sample).toBe(true)
    expect(verifySignedRecord(issued.cbor, issued.signature, sampleSigner.publicKey).ok).toBe(true)
  })

  it('reuses a stored record byte for byte', async () => {
    const issuer = createRecordIssuer(job(), { origin: ORIGIN, signer })
    const issued = (await issuer.issue({ number: 1, values: { name: 'Ada' } }))!
    const again = createRecordIssuer(job(), {
      origin: ORIGIN,
      signer: createSeedSigner(new Uint8Array(32).fill(9)),
    })
    const reused = (await again.issue({
      number: 1,
      values: { name: 'Changed' },
      stored: { record: issued.cbor, signature: issued.signature },
    }))!
    expect(reused.url).toBe(issued.url)
    expect(reused.cbor).toBe(issued.cbor)
    expect(again.system(reused)).toEqual(issuer.system(issued))
  })

  it('fails rows without a name or with a broken stored record', async () => {
    const issuer = createRecordIssuer(job(), { origin: ORIGIN, signer })
    await expect(issuer.issue({ number: 1, values: { name: '  ' } })).rejects.toMatchObject({
      code: 'name_missing',
    })
    await expect(
      issuer.issue({
        number: 1,
        values: {},
        stored: { record: new Uint8Array([1]), signature: new Uint8Array(64) },
      }),
    ).rejects.toMatchObject({ code: 'record_invalid' })
  })

  it('warns about dense verify links and blocks links over 1200 bytes', async () => {
    const issuer = createRecordIssuer(job(), { origin: ORIGIN, signer })
    const dense = (await issuer.issue({
      number: 1,
      values: { name: 'Ada', course: 'x'.repeat(450) },
    }))!
    expect(dense.urlSize).toBe('warn')
    await expect(
      issuer.issue({ number: 2, values: { name: 'Ada', course: 'x'.repeat(800) } }),
    ).rejects.toMatchObject({ code: 'url_too_long' })

    const sizes = await checkVerifyUrlSizes(
      job({
        rows: [
          { number: 1, values: { name: 'A', course: 'short' } },
          { number: 2, values: { name: 'B', course: 'x'.repeat(450) } },
          { number: 3, values: { name: 'C', course: 'x'.repeat(800) } },
        ],
      }),
      ORIGIN,
    )
    expect(sizes.map((issue) => [issue.number, issue.status])).toEqual([
      [2, 'warn'],
      [3, 'block'],
    ])
    expect(sizes[1]!.bytes).toBeGreaterThan(1200)
    expect(await checkVerifyUrlSizes(job({ kind: 'plain' }), ORIGIN)).toEqual([])
  })

  it('decodes what it signs', async () => {
    const issuer = createRecordIssuer(job(), { origin: ORIGIN, signer })
    const issued = (await issuer.issue({ number: 1, values: { name: 'Ada' } }))!
    expect(decodeRecord(issued.cbor)).toMatchObject({
      ok: true,
      value: { project: 'Spring Hackathon' },
    })
  })
})
