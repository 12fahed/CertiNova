import { toEpochDays } from './days.ts'
import { createHashedRecipient } from './privacy.ts'
import { cryptoRandom, type RandomSource } from './random.ts'
import { ID_LENGTH, RECORD_VERSION, encodeRecord, type CertificateRecord } from './record.ts'

export interface RecordInput {
  readonly keyId: Uint8Array
  readonly project: string
  readonly recipientName: string
  /** Privacy mode: store a salted name hash instead of the name. */
  readonly hideName?: boolean
  readonly fields?: Readonly<Record<string, string>>
  readonly issuedOn?: Date
  readonly expiresOn?: Date
  readonly designHash?: Uint8Array
  readonly sample?: boolean
}

export interface CreateRecordOptions {
  readonly random?: RandomSource
  readonly now?: () => Date
}

/** Builds a v1 record with a fresh random ID. Throws RecordError if the input breaks a rule. */
export function createRecord(
  input: RecordInput,
  { random = cryptoRandom, now = () => new Date() }: CreateRecordOptions = {},
): CertificateRecord {
  const id = random(ID_LENGTH)
  const record: CertificateRecord = {
    version: RECORD_VERSION,
    id,
    keyId: input.keyId,
    issuedOn: toEpochDays(input.issuedOn ?? now()),
    recipient: input.hideName
      ? createHashedRecipient(input.recipientName, random)
      : { kind: 'name', name: input.recipientName },
    project: input.project,
    fields: { ...input.fields },
    ...(input.expiresOn && { expiresOn: toEpochDays(input.expiresOn) }),
    ...(input.designHash && { designHash: input.designHash }),
    sample: input.sample ?? false,
  }
  encodeRecord(record)
  return record
}
