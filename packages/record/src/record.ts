import { decodeCbor, encodeCbor, type CborMap, type CborValue } from './cbor.ts'
import { ErrorCode, RecordError, attempt, type Result } from './errors.ts'

export const RECORD_VERSION = 1
export const ID_LENGTH = 16
export const KEY_ID_LENGTH = 8
export const NAME_HASH_LENGTH = 16
export const SALT_LENGTH = 8
export const DESIGN_HASH_LENGTH = 16

// CBOR map keys of record v1.
export const RecordKey = {
  Version: 'v',
  Id: 'id',
  KeyId: 'k',
  IssuedOn: 't',
  Name: 'n',
  NameHash: 'h',
  Salt: 's',
  Project: 'p',
  Fields: 'f',
  ExpiresOn: 'x',
  DesignHash: 'd',
  Sample: 'z',
} as const

const KNOWN_KEYS: ReadonlySet<string> = new Set(Object.values(RecordKey))

export type Recipient =
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'hashed'; readonly nameHash: Uint8Array; readonly salt: Uint8Array }

export interface CertificateRecord {
  readonly version: typeof RECORD_VERSION
  readonly id: Uint8Array
  readonly keyId: Uint8Array
  /** Issue date in whole days since 1970-01-01 UTC. */
  readonly issuedOn: number
  readonly recipient: Recipient
  readonly project: string
  /** Design placeholder values except the name. Empty when there are none. */
  readonly fields: Readonly<Record<string, string>>
  /** Expiry date in whole days since 1970-01-01 UTC. */
  readonly expiresOn?: number
  readonly designHash?: Uint8Array
  /** True only on test exports. */
  readonly sample: boolean
}

export function isSupportedRecordVersion(version: unknown): version is typeof RECORD_VERSION {
  return version === RECORD_VERSION
}

// Throws RecordError if the record breaks a v1 rule. Encoding is canonical: absent optional
// fields, an empty `fields` object and `sample: false` are all omitted from the map.
export function encodeRecord(record: CertificateRecord): Uint8Array {
  const map = recordToMap(record)
  parseRecordMap(map)
  return encodeCbor(map)
}

export function decodeRecord(bytes: Uint8Array): Result<CertificateRecord> {
  return attempt(() => parseRecordMap(decodeCbor(bytes)))
}

function recordToMap(record: CertificateRecord): CborMap {
  const map = new Map<string, CborValue>([
    [RecordKey.Version, record.version],
    [RecordKey.Id, record.id],
    [RecordKey.KeyId, record.keyId],
    [RecordKey.IssuedOn, record.issuedOn],
    [RecordKey.Project, record.project],
  ])
  if (record.recipient.kind === 'name') {
    map.set(RecordKey.Name, record.recipient.name)
  } else {
    map.set(RecordKey.NameHash, record.recipient.nameHash)
    map.set(RecordKey.Salt, record.recipient.salt)
  }
  const fields = Object.entries(record.fields)
  if (fields.length > 0) map.set(RecordKey.Fields, new Map(fields))
  if (record.expiresOn !== undefined) map.set(RecordKey.ExpiresOn, record.expiresOn)
  if (record.designHash !== undefined) map.set(RecordKey.DesignHash, record.designHash)
  if (record.sample) map.set(RecordKey.Sample, 1)
  return map
}

// Validates a decoded CBOR value against the v1 schema. Checks run in a fixed order so that
// every invalid input maps to one stable error code.
export function parseRecordMap(value: CborValue): CertificateRecord {
  if (!(value instanceof Map)) throw new RecordError(ErrorCode.RecordNotMap, 'record is not a map')
  const map: CborMap = value

  if (!map.has(RecordKey.Version)) throw missing(RecordKey.Version)
  const version = map.get(RecordKey.Version)
  if (!isSupportedRecordVersion(version)) {
    throw new RecordError(
      ErrorCode.RecordUnsupportedVersion,
      `unsupported version ${String(version)}`,
    )
  }
  for (const key of map.keys()) {
    if (!KNOWN_KEYS.has(key))
      throw new RecordError(ErrorCode.RecordUnknownKey, `unknown key "${key}"`)
  }

  const id = requiredBytes(map, RecordKey.Id, ID_LENGTH)
  const keyId = requiredBytes(map, RecordKey.KeyId, KEY_ID_LENGTH)
  const issuedOn = requiredUint(map, RecordKey.IssuedOn)
  const project = requiredText(map, RecordKey.Project)
  const recipient = parseRecipient(map)
  const fields = parseFields(map.get(RecordKey.Fields))

  const expiresOn = optionalUint(map, RecordKey.ExpiresOn)
  if (expiresOn !== undefined && expiresOn < issuedOn) {
    throw new RecordError(ErrorCode.RecordExpiryBeforeIssue, 'expiry is before the issue date')
  }
  const designHash = map.has(RecordKey.DesignHash)
    ? requiredBytes(map, RecordKey.DesignHash, DESIGN_HASH_LENGTH)
    : undefined
  const sample = map.get(RecordKey.Sample)
  if (sample !== undefined && sample !== 1) {
    throw new RecordError(ErrorCode.RecordInvalidSampleFlag, 'sample flag must be 1 when present')
  }

  return {
    version,
    id,
    keyId,
    issuedOn,
    recipient,
    project,
    fields,
    ...(expiresOn !== undefined && { expiresOn }),
    ...(designHash !== undefined && { designHash }),
    sample: sample === 1,
  }
}

function parseRecipient(map: CborMap): Recipient {
  const hasName = map.has(RecordKey.Name)
  const hasHash = map.has(RecordKey.NameHash)
  const hasSalt = map.has(RecordKey.Salt)
  if (hasName && (hasHash || hasSalt)) {
    throw new RecordError(ErrorCode.RecordNameConflict, 'record has both a name and a name hash')
  }
  if (hasName) return { kind: 'name', name: requiredText(map, RecordKey.Name) }
  if (!hasHash && !hasSalt) throw missing(RecordKey.Name)
  if (!hasHash || !hasSalt) {
    throw new RecordError(
      ErrorCode.RecordIncompletePrivacy,
      'name hash and salt must come together',
    )
  }
  return {
    kind: 'hashed',
    nameHash: requiredBytes(map, RecordKey.NameHash, NAME_HASH_LENGTH),
    salt: requiredBytes(map, RecordKey.Salt, SALT_LENGTH),
  }
}

function parseFields(value: CborValue | undefined): Readonly<Record<string, string>> {
  if (value === undefined) return {}
  if (!(value instanceof Map)) throw invalid(RecordKey.Fields, 'a map')
  if (value.size === 0) {
    throw new RecordError(ErrorCode.RecordEmptyFields, 'an empty "f" map must be omitted')
  }
  const entries: [string, string][] = []
  for (const [key, item] of value) {
    if (typeof item !== 'string') throw invalid(`${RecordKey.Fields}.${key}`, 'text')
    entries.push([key, item])
  }
  return Object.fromEntries(entries)
}

function requiredBytes(map: CborMap, key: string, length: number): Uint8Array {
  const value = map.get(key)
  if (value === undefined) throw missing(key)
  if (!(value instanceof Uint8Array)) throw invalid(key, 'a byte string')
  if (value.length !== length) {
    throw new RecordError(
      ErrorCode.RecordInvalidLength,
      `"${key}" must be ${length} bytes, got ${value.length}`,
    )
  }
  return value
}

function requiredText(map: CborMap, key: string): string {
  const value = map.get(key)
  if (value === undefined) throw missing(key)
  if (typeof value !== 'string' || value.length === 0) throw invalid(key, 'non-empty text')
  return value
}

function requiredUint(map: CborMap, key: string): number {
  const value = map.get(key)
  if (value === undefined) throw missing(key)
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw invalid(key, 'an unsigned integer')
  }
  return value
}

function optionalUint(map: CborMap, key: string): number | undefined {
  return map.has(key) ? requiredUint(map, key) : undefined
}

function missing(key: string): RecordError {
  return new RecordError(ErrorCode.RecordMissingField, `missing required key "${key}"`)
}

function invalid(key: string, expected: string): RecordError {
  return new RecordError(ErrorCode.RecordInvalidField, `"${key}" must be ${expected}`)
}
