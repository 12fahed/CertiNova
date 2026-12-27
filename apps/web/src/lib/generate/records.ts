import type { RowValues, SystemValues } from '@certinova/render'
import { recordInputs } from '@certinova/render/layout'
import {
  RecordError,
  SEED_LENGTH,
  SIGNATURE_LENGTH,
  buildVerifyUrl,
  checkUrlSize,
  createRecord,
  createSeedSigner,
  decodeRecord,
  deriveKeyId,
  encodeRecord,
  fromEpochDays,
  shortId,
  signRecord,
  type CertificateRecord,
  type RandomSource,
  type Signer,
  type UrlSizeStatus,
} from '@certinova/render/record'
import { RowError } from './errors.ts'
import { rowSource, type GenerateJob, type GenerateRow } from './job.ts'

/** Where verifiable batches get their signing key. P7/P8 supply the real ones. */
export interface KeyProvider {
  signer(): Promise<Signer>
}

const cryptoRandom: RandomSource = (length) => crypto.getRandomValues(new Uint8Array(length))

/** A throwaway key, new for every test export. It is never registered, so it proves nothing. */
export function sampleKeyProvider(random: RandomSource = cryptoRandom): KeyProvider {
  return { signer: async () => createSeedSigner(random(SEED_LENGTH)) }
}

/** The signed record of one row. */
export interface IssuedRecord {
  /** Deterministic CBOR, as signed. Store it with the batch row. */
  readonly cbor: Uint8Array
  readonly signature: Uint8Array
  /** The verify URL in the QR code and embedded in the file. */
  readonly url: string
  readonly shortId: string
  /** `warn`: dense QR code. Rows over the limit fail instead. */
  readonly urlSize: Exclude<UrlSizeStatus, 'block'>
  readonly record: CertificateRecord
}

export interface RecordIssuer {
  /** Null for plain certificates. Throws RowError when the row cannot get a record. */
  issue(row: GenerateRow): Promise<IssuedRecord | null>
  /** Short ID and dates the design prints for the row. */
  system(record: IssuedRecord | null): SystemValues
}

export interface RecordIssuerOptions {
  /** Required for sample and verifiable jobs. */
  readonly signer?: Signer
  readonly origin: string
  readonly random?: RandomSource
}

const ZERO_SIGNATURE = new Uint8Array(SIGNATURE_LENGTH)

export function createRecordIssuer(job: GenerateJob, options: RecordIssuerOptions): RecordIssuer {
  const { origin } = options
  const signer = job.kind === 'plain' ? undefined : options.signer
  if (job.kind !== 'plain' && !signer) throw new TypeError(`${job.kind} jobs need a signer`)
  const keyId = signer && deriveKeyId(signer.publicKey)
  const random = options.random ?? cryptoRandom

  function finish(cbor: Uint8Array, signature: Uint8Array, record: CertificateRecord) {
    const url = buildVerifyUrl(origin, { cbor, signature })
    const urlSize = checkUrlSize(url)
    if (urlSize === 'block') throw tooLong(url)
    return { cbor, signature, url, shortId: shortId(record.id), urlSize, record }
  }

  async function reuse(row: GenerateRow): Promise<IssuedRecord> {
    const { record: cbor, signature } = row.stored!
    const decoded = decodeRecord(cbor)
    if (!decoded.ok) throw new RowError('record_invalid', decoded.message)
    return finish(cbor, signature, decoded.value)
  }

  async function sign(row: GenerateRow): Promise<IssuedRecord> {
    const record = buildRecord(job, row.values, keyId!, random)
    const cbor = encodeRecord(record)
    // The signature has a fixed length, so the size is known before signing.
    const probe = buildVerifyUrl(origin, { cbor, signature: ZERO_SIGNATURE })
    if (checkUrlSize(probe) === 'block') throw tooLong(probe)
    const signed = await signRecord(record, signer!)
    return finish(signed.cbor, signed.signature, record)
  }

  return {
    issue(row) {
      if (job.kind === 'plain') return Promise.resolve(null)
      return row.stored ? reuse(row) : sign(row)
    },
    system(issued) {
      if (!issued) {
        return { shortId: '', issueDate: job.issueDate, expiryDate: job.expiryDate ?? null }
      }
      const { record } = issued
      return {
        shortId: issued.shortId,
        issueDate: fromEpochDays(record.issuedOn),
        expiryDate: record.expiresOn === undefined ? null : fromEpochDays(record.expiresOn),
      }
    },
  }
}

function buildRecord(
  job: GenerateJob,
  values: RowValues,
  keyId: Uint8Array,
  random: RandomSource,
): CertificateRecord {
  const { name, fields } = recordInputs(job.design, values)
  if (name === null || name.trim() === '') throw new RowError('name_missing', 'The row has no name')
  try {
    return createRecord(
      {
        keyId,
        project: job.projectTitle,
        recipientName: name,
        hideName: job.privacyMode ?? false,
        fields,
        issuedOn: job.issueDate,
        ...(job.expiryDate && { expiresOn: job.expiryDate }),
        ...(job.designHash && { designHash: job.designHash }),
        sample: job.kind === 'sample',
      },
      { random },
    )
  } catch (error) {
    if (error instanceof RecordError) throw new RowError(error.code, error.message)
    throw error
  }
}

function tooLong(url: string): RowError {
  const bytes = new TextEncoder().encode(url).length
  return new RowError('url_too_long', `The verify link is ${bytes} bytes, too long for a QR code`)
}

export interface UrlSizeIssue {
  readonly number: number
  readonly bytes: number
  readonly status: 'warn' | 'block'
}

/**
 * Rows whose verify link is dense (`warn`) or too long (`block`), before anything is signed.
 * Rows that carry a stored record are measured as stored.
 */
export async function checkVerifyUrlSizes(
  job: GenerateJob,
  origin: string,
  pageSize = 500,
): Promise<UrlSizeIssue[]> {
  if (job.kind === 'plain') return []
  const source = rowSource(job.rows)
  const keyId = new Uint8Array(8)
  const issues: UrlSizeIssue[] = []
  for (let offset = 0; offset < source.count; offset += pageSize) {
    for (const row of await source.read(offset, pageSize)) {
      let cbor: Uint8Array
      try {
        cbor = row.stored?.record ?? encodeRecord(buildRecord(job, row.values, keyId, cryptoRandom))
      } catch {
        continue
      }
      const url = buildVerifyUrl(origin, { cbor, signature: ZERO_SIGNATURE })
      const status = checkUrlSize(url)
      if (status !== 'ok') {
        issues.push({ number: row.number, bytes: new TextEncoder().encode(url).length, status })
      }
    }
  }
  return issues
}
