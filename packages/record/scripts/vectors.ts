// Builds test-vectors/v1.json. Pure and deterministic: fixed seeds, IDs and salts, and Ed25519
// signatures are deterministic. Runs in Node and the browser so the vector test can regenerate it.
import { base64UrlEncode } from '../src/base64url.ts'
import { compareBytes, concatBytes, toHex, utf8Encode } from '../src/bytes.ts'
import { Major, encodeCbor, head, type CborValue } from '../src/cbor.ts'
import { sha256Prefix } from '../src/digest.ts'
import {
  RECORD_VERSION,
  SIGNATURE_PREFIX,
  buildVerifyUrl,
  checkUrlSize,
  computeDesignHash,
  createSeedSigner,
  deriveKeyId,
  encodeFragment,
  encodeRecord,
  hashName,
  normaliseName,
  parseShortId,
  shortId,
  signRecord,
  signingMessage,
  toEpochDays,
  type CertificateRecord,
  type ErrorCode,
  type Signer,
} from '../src/index.ts'

export const VERIFY_ORIGIN = 'https://verify.example'

export interface VectorKey {
  name: string
  seed: string
  publicKey: string
  keyId: string
}

export interface ValidVector {
  name: string
  description: string
  key: string
  record: Record<string, unknown>
  cbor: string
  signature: string
  url: string
  urlBytes: number
  urlSize: string
  shortId: string
  matchingNames?: string[]
  nonMatchingNames?: string[]
}

export interface InvalidVector {
  name: string
  description: string
  fragment: string
  error: ErrorCode
}

export interface NameVector {
  input: string
  normalised: string
  salt: string
  hash: string
}

export interface ShortIdVector {
  input: string
  parsed: string | null
}

export interface VectorFile {
  format: string
  version: number
  signaturePrefix: string
  verifyOrigin: string
  keys: VectorKey[]
  valid: ValidVector[]
  invalid: InvalidVector[]
  names: NameVector[]
  shortIds: ShortIdVector[]
}

const fixed = (label: string, length: number): Uint8Array =>
  sha256Prefix(utf8Encode(`certinova-test-vector:${label}`), length)

const ISSUED = toEpochDays(new Date('2026-12-01T00:00:00Z'))
const EXPIRES = toEpochDays(new Date('2028-12-01T00:00:00Z'))

export async function generateVectors(): Promise<VectorFile> {
  const signers = {
    'issuer-a': createSeedSigner(fixed('key:issuer-a', 32)),
    'issuer-b': createSeedSigner(fixed('key:issuer-b', 32)),
  }
  const keys = Object.entries(signers).map(([name, signer]) => ({
    name,
    seed: toHex(fixed(`key:${name}`, 32)),
    publicKey: toHex(signer.publicKey),
    keyId: toHex(deriveKeyId(signer.publicKey)),
  }))
  const keyA = signers['issuer-a']
  return {
    format: 'certinova-record',
    version: RECORD_VERSION,
    signaturePrefix: SIGNATURE_PREFIX,
    verifyOrigin: VERIFY_ORIGIN,
    keys,
    valid: await validVectors(signers),
    invalid: await invalidVectors(keyA),
    names: nameVectors(),
    shortIds: shortIdVectors(),
  }
}

type Signers = Record<'issuer-a' | 'issuer-b', Signer>

async function validVectors(signers: Signers): Promise<ValidVector[]> {
  const keyIdA = deriveKeyId(signers['issuer-a'].publicKey)
  const keyIdB = deriveKeyId(signers['issuer-b'].publicKey)
  const base = (name: string, keyId = keyIdA) =>
    ({
      version: RECORD_VERSION,
      id: fixed(`id:${name}`, 16),
      keyId,
      issuedOn: ISSUED,
      recipient: { kind: 'name', name: 'Ada Lovelace' },
      project: 'Introduction to Computing',
      fields: {},
      sample: false,
    }) satisfies CertificateRecord
  const hashed = (name: string, label: string) => {
    const salt = fixed(`salt:${label}`, 8)
    return { kind: 'hashed', nameHash: hashName(name, salt), salt } as const
  }
  const manyFields = Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [
      `field_${String(i + 1).padStart(2, '0')}`,
      `Value ${i + 1}`,
    ]),
  )

  const cases: [string, string, keyof Signers, CertificateRecord, Partial<ValidVector>?][] = [
    ['plain', 'Recipient name in clear, no optional keys.', 'issuer-a', base('plain')],
    [
      'privacy',
      'Privacy mode: salted name hash instead of the name.',
      'issuer-a',
      { ...base('privacy'), recipient: hashed('Ada Lovelace', 'privacy') },
      {
        matchingNames: ['Ada Lovelace', '  ada   LOVELACE ', 'ADA\tLOVELACE'],
        nonMatchingNames: ['Ada Byron', 'AdaLovelace'],
      },
    ],
    ['sample', 'Test export: sample flag z = 1.', 'issuer-a', { ...base('sample'), sample: true }],
    [
      'expiry',
      'Expiry date two years after issue.',
      'issuer-a',
      { ...base('expiry'), expiresOn: EXPIRES },
    ],
    [
      'expiry-same-day',
      'Expiry equal to the issue date is allowed.',
      'issuer-a',
      { ...base('expiry-same-day'), expiresOn: ISSUED },
    ],
    [
      'design-hash',
      'Design hash of the published design snapshot.',
      'issuer-a',
      { ...base('design-hash'), designHash: computeDesignHash(utf8Encode('{"design":"example"}')) },
    ],
    [
      'devanagari',
      'Unicode name, project and field values in Devanagari.',
      'issuer-a',
      {
        ...base('devanagari'),
        recipient: { kind: 'name', name: 'अनन्या शर्मा' },
        project: 'हिंदी कार्यशाला',
        fields: { course: 'संगणक विज्ञान' },
      },
    ],
    [
      'devanagari-privacy',
      'Privacy mode with a Devanagari name.',
      'issuer-a',
      { ...base('devanagari-privacy'), recipient: hashed('अनन्या शर्मा', 'devanagari-privacy') },
      { matchingNames: [' अनन्या   शर्मा '], nonMatchingNames: ['अनन्या'] },
    ],
    [
      'many-placeholders',
      'Twelve design placeholders in f.',
      'issuer-a',
      { ...base('many-placeholders'), fields: manyFields },
    ],
    [
      'all-optional',
      'Privacy mode with fields, expiry, design hash and sample flag.',
      'issuer-b',
      {
        ...base('all-optional', keyIdB),
        recipient: hashed('Grace Hopper', 'all-optional'),
        fields: { grade: 'A', hours: '40' },
        expiresOn: EXPIRES,
        designHash: computeDesignHash(utf8Encode('design-snapshot')),
        sample: true,
      },
      { matchingNames: ['grace hopper'], nonMatchingNames: ['Grace Murray Hopper'] },
    ],
    [
      'large',
      'Long field values that push the URL past the warning threshold.',
      'issuer-a',
      {
        ...base('large'),
        fields: Object.fromEntries(
          Array.from({ length: 6 }, (_, i) => [
            `note_${i + 1}`,
            `Line ${i + 1}: ${'x'.repeat(60)}`,
          ]),
        ),
      },
    ],
  ]

  const out: ValidVector[] = []
  for (const [name, description, key, record, extra] of cases) {
    const signed = await signRecord(record, signers[key])
    const url = buildVerifyUrl(VERIFY_ORIGIN, signed)
    out.push({
      name,
      description,
      key,
      record: recordView(record),
      cbor: toHex(signed.cbor),
      signature: toHex(signed.signature),
      url,
      urlBytes: utf8Encode(url).length,
      urlSize: checkUrlSize(url),
      shortId: shortId(record.id),
      ...extra,
    })
  }
  return out
}

// JSON view keyed like the CBOR map, byte strings as lower-case hex.
function recordView(record: CertificateRecord): Record<string, unknown> {
  const { recipient } = record
  return {
    v: record.version,
    id: toHex(record.id),
    k: toHex(record.keyId),
    t: record.issuedOn,
    ...(recipient.kind === 'name'
      ? { n: recipient.name }
      : { h: toHex(recipient.nameHash), s: toHex(recipient.salt) }),
    p: record.project,
    ...(Object.keys(record.fields).length > 0 && { f: record.fields }),
    ...(record.expiresOn !== undefined && { x: record.expiresOn }),
    ...(record.designHash !== undefined && { d: toHex(record.designHash) }),
    ...(record.sample && { z: 1 }),
  }
}

type Entry = readonly [string, Uint8Array]

const enc = (value: CborValue): Uint8Array => encodeCbor(value)

// Map with entries in the given order and an optional custom head, for building bad encodings.
function rawMap(entries: readonly Entry[], mapHead = head(Major.Map, entries.length)): Uint8Array {
  return concatBytes(mapHead, ...entries.flatMap(([key, value]) => [enc(key), value]))
}

function sorted(entries: readonly Entry[]): Entry[] {
  return [...entries].sort((a, b) => compareBytes(enc(a[0]), enc(b[0])))
}

function withEntry(entries: readonly Entry[], key: string, value: Uint8Array): Entry[] {
  return sorted([...entries.filter(([k]) => k !== key), [key, value]])
}

function without(entries: readonly Entry[], ...keys: string[]): Entry[] {
  return entries.filter(([k]) => !keys.includes(k))
}

async function invalidVectors(signer: Signer): Promise<InvalidVector[]> {
  const keyId = deriveKeyId(signer.publicKey)
  const record: CertificateRecord = {
    version: RECORD_VERSION,
    id: fixed('id:invalid', 16),
    keyId,
    issuedOn: ISSUED,
    recipient: { kind: 'name', name: 'Ada Lovelace' },
    project: 'Introduction to Computing',
    fields: {},
    sample: false,
  }
  const good = encodeRecord(record)
  const base: Entry[] = sorted([
    ['v', enc(1)],
    ['id', enc(record.id)],
    ['k', enc(keyId)],
    ['t', enc(ISSUED)],
    ['n', enc('Ada Lovelace')],
    ['p', enc(record.project)],
  ])
  const hashFields: Entry[] = [
    ['h', enc(fixed('hash', 16))],
    ['s', enc(fixed('salt', 8))],
  ]
  const sign = (bytes: Uint8Array) => signer.sign(signingMessage(bytes))
  const fragment = async (bytes: Uint8Array) =>
    encodeFragment({ cbor: bytes, signature: await sign(bytes) })
  const goodSignature = await sign(good)

  // Each case has one defect. Bad CBOR still carries a valid signature over its bytes, so a
  // verifier that checks the signature first reports the same error.
  const cbor: [string, string, ErrorCode, Uint8Array][] = [
    ['truncated', 'Record cut short by one byte.', 'cbor_truncated', good.subarray(0, -1)],
    [
      'trailing-bytes',
      'One extra byte after the map.',
      'cbor_trailing_bytes',
      concatBytes(good, Uint8Array.of(0)),
    ],
    [
      'non-shortest-uint',
      't encoded with a 4-byte argument where 2 bytes suffice.',
      'cbor_non_canonical',
      rawMap(withEntry(base, 't', Uint8Array.of(0x1a, 0, 0, ISSUED >> 8, ISSUED & 0xff))),
    ],
    [
      'non-shortest-small-uint',
      'v = 1 encoded with a 1-byte argument.',
      'cbor_non_canonical',
      rawMap(withEntry(base, 'v', Uint8Array.of(0x18, 0x01))),
    ],
    [
      'non-shortest-text-length',
      'Text length 12 encoded with a 1-byte argument.',
      'cbor_non_canonical',
      rawMap(
        withEntry(base, 'n', concatBytes(Uint8Array.of(0x78, 12), utf8Encode('Ada Lovelace'))),
      ),
    ],
    [
      'non-shortest-map-length',
      'Map length 6 encoded with a 1-byte argument.',
      'cbor_non_canonical',
      rawMap(base, Uint8Array.of(0xb8, base.length)),
    ],
    [
      'non-shortest-uint64',
      't encoded with an 8-byte argument.',
      'cbor_non_canonical',
      rawMap(
        withEntry(base, 't', Uint8Array.of(0x1b, 0, 0, 0, 0, 0, 0, ISSUED >> 8, ISSUED & 0xff)),
      ),
    ],
    [
      'uint-above-2^53',
      't = 2^53, above the safe integer range.',
      'cbor_int_out_of_range',
      rawMap(withEntry(base, 't', Uint8Array.of(0x1b, 0, 0x20, 0, 0, 0, 0, 0, 0))),
    ],
    [
      'indefinite-map',
      'Indefinite-length map.',
      'cbor_indefinite_length',
      concatBytes(rawMap(base, Uint8Array.of(0xbf)), Uint8Array.of(0xff)),
    ],
    [
      'indefinite-text',
      'Name as an indefinite-length text string.',
      'cbor_indefinite_length',
      rawMap(
        withEntry(
          base,
          'n',
          concatBytes(Uint8Array.of(0x7f), enc('Ada Lovelace'), Uint8Array.of(0xff)),
        ),
      ),
    ],
    [
      'unsorted-keys',
      'Keys "n" and "k" swapped.',
      'cbor_unsorted_keys',
      rawMap(swap(base, 'k', 'n')),
    ],
    [
      'unsorted-id-first',
      'Key "id" placed first. Encoded keys sort by length first, so "id" comes last.',
      'cbor_unsorted_keys',
      rawMap([...base.filter(([k]) => k === 'id'), ...base.filter(([k]) => k !== 'id')]),
    ],
    [
      'duplicate-key',
      'Key "p" appears twice.',
      'cbor_duplicate_key',
      rawMap(
        base.flatMap((entry): Entry[] =>
          entry[0] === 'p' ? [entry, ['p', enc('Other')]] : [entry],
        ),
      ),
    ],
    [
      'reserved-additional-info',
      'Additional info 28 is reserved.',
      'cbor_malformed',
      rawMap(withEntry(base, 't', Uint8Array.of(0x1c))),
    ],
    [
      'float',
      't as a float64.',
      'cbor_unsupported_type',
      rawMap(withEntry(base, 't', float64(ISSUED))),
    ],
    [
      'negative-int',
      't as a negative integer.',
      'cbor_unsupported_type',
      rawMap(withEntry(base, 't', Uint8Array.of(0x20))),
    ],
    [
      'tag',
      't wrapped in tag 1 (epoch time).',
      'cbor_unsupported_type',
      rawMap(withEntry(base, 't', concatBytes(Uint8Array.of(0xc1), enc(ISSUED)))),
    ],
    [
      'array',
      'p as an array.',
      'cbor_unsupported_type',
      rawMap(withEntry(base, 'p', Uint8Array.of(0x80))),
    ],
    [
      'non-text-key',
      'A map key that is an integer.',
      'cbor_unsupported_type',
      concatBytes(
        head(Major.Map, base.length + 1),
        Uint8Array.of(0x00, 0x00),
        ...base.flatMap(([k, v]) => [enc(k), v]),
      ),
    ],
    [
      'invalid-utf8',
      'Name with an invalid UTF-8 byte.',
      'cbor_invalid_utf8',
      rawMap(withEntry(base, 'n', Uint8Array.of(0x63, 0x41, 0xff, 0x42))),
    ],
    [
      'overlong-utf8',
      'Name with an overlong UTF-8 encoding of "/".',
      'cbor_invalid_utf8',
      rawMap(withEntry(base, 'n', Uint8Array.of(0x62, 0xc0, 0xaf))),
    ],
    ['not-a-map', 'Top-level item is a text string.', 'record_not_map', enc('certinova')],
    [
      'version-2',
      'Format version 2.',
      'record_unsupported_version',
      rawMap(withEntry(base, 'v', enc(2))),
    ],
    [
      'version-text',
      'Version as the text "1".',
      'record_unsupported_version',
      rawMap(withEntry(base, 'v', enc('1'))),
    ],
    ['missing-version', 'No "v" key.', 'record_missing_field', rawMap(without(base, 'v'))],
    [
      'unknown-map-key',
      'Extra key "q".',
      'record_unknown_key',
      rawMap(withEntry(base, 'q', enc('x'))),
    ],
    ['missing-id', 'No "id" key.', 'record_missing_field', rawMap(without(base, 'id'))],
    ['missing-key-id', 'No "k" key.', 'record_missing_field', rawMap(without(base, 'k'))],
    ['missing-issue-date', 'No "t" key.', 'record_missing_field', rawMap(without(base, 't'))],
    ['missing-project', 'No "p" key.', 'record_missing_field', rawMap(without(base, 'p'))],
    [
      'missing-name',
      'Neither "n" nor "h" and "s".',
      'record_missing_field',
      rawMap(without(base, 'n')),
    ],
    [
      'name-and-hash',
      'Both "n" and "h" with "s".',
      'record_name_conflict',
      rawMap(sorted([...base, ...hashFields])),
    ],
    [
      'hash-without-salt',
      '"h" without "s".',
      'record_incomplete_privacy',
      rawMap(sorted([...without(base, 'n'), hashFields[0]!])),
    ],
    [
      'salt-without-hash',
      '"s" without "h".',
      'record_incomplete_privacy',
      rawMap(sorted([...without(base, 'n'), hashFields[1]!])),
    ],
    [
      'id-15-bytes',
      '"id" is 15 bytes.',
      'record_invalid_length',
      rawMap(withEntry(base, 'id', enc(fixed('id', 15)))),
    ],
    [
      'key-id-7-bytes',
      '"k" is 7 bytes.',
      'record_invalid_length',
      rawMap(withEntry(base, 'k', enc(keyId.subarray(0, 7)))),
    ],
    [
      'hash-15-bytes',
      '"h" is 15 bytes.',
      'record_invalid_length',
      rawMap(sorted([...without(base, 'n'), ['h', enc(fixed('hash', 15))], hashFields[1]!])),
    ],
    [
      'salt-9-bytes',
      '"s" is 9 bytes.',
      'record_invalid_length',
      rawMap(sorted([...without(base, 'n'), hashFields[0]!, ['s', enc(fixed('salt', 9))]])),
    ],
    [
      'design-hash-17-bytes',
      '"d" is 17 bytes.',
      'record_invalid_length',
      rawMap(withEntry(base, 'd', enc(fixed('design', 17)))),
    ],
    [
      'id-as-text',
      '"id" as a text string.',
      'record_invalid_field',
      rawMap(withEntry(base, 'id', enc('0123456789abcdef'))),
    ],
    [
      'empty-name',
      '"n" is the empty string.',
      'record_invalid_field',
      rawMap(withEntry(base, 'n', enc(''))),
    ],
    [
      'empty-project',
      '"p" is the empty string.',
      'record_invalid_field',
      rawMap(withEntry(base, 'p', enc(''))),
    ],
    [
      'issue-date-as-text',
      '"t" as text.',
      'record_invalid_field',
      rawMap(withEntry(base, 't', enc('2026-12-01'))),
    ],
    [
      'empty-fields',
      '"f" present as an empty map. It must be omitted.',
      'record_empty_fields',
      rawMap(withEntry(base, 'f', Uint8Array.of(0xa0))),
    ],
    [
      'field-not-text',
      'A value in "f" is an integer.',
      'record_invalid_field',
      rawMap(withEntry(base, 'f', enc(new Map([['grade', 1]])))),
    ],
    [
      'expiry-before-issue',
      '"x" is one day before "t".',
      'record_expiry_before_issue',
      rawMap(withEntry(base, 'x', enc(ISSUED - 1))),
    ],
    [
      'sample-zero',
      '"z" = 0. Non-sample records omit "z".',
      'record_invalid_sample_flag',
      rawMap(withEntry(base, 'z', enc(0))),
    ],
    ['sample-two', '"z" = 2.', 'record_invalid_sample_flag', rawMap(withEntry(base, 'z', enc(2)))],
  ]

  const out: InvalidVector[] = []
  for (const [name, description, error, bytes] of cbor) {
    out.push({ name, description, fragment: await fragment(bytes), error })
  }

  const flipped = goodSignature.slice()
  flipped[0] = flipped[0]! ^ 0x01
  const signedWith = async (prefix: string) => signer.sign(concatBytes(utf8Encode(prefix), good))
  const encoded = base64UrlEncode(good)
  const sig = base64UrlEncode(goodSignature)
  const unknownKeyRecord = encodeRecord({ ...record, keyId: fixed('unknown-key', 8) })

  out.push(
    {
      name: 'bad-signature',
      description: 'First signature byte flipped.',
      fragment: encodeFragment({ cbor: good, signature: flipped }),
      error: 'signature_invalid',
    },
    {
      name: 'wrong-prefix',
      description: 'Signed with prefix "certinova:v2:".',
      fragment: encodeFragment({ cbor: good, signature: await signedWith('certinova:v2:') }),
      error: 'signature_invalid',
    },
    {
      name: 'no-prefix',
      description: 'Signature over the CBOR bytes without the prefix.',
      fragment: encodeFragment({ cbor: good, signature: await signedWith('') }),
      error: 'signature_invalid',
    },
    {
      name: 'signature-63-bytes',
      description: 'Signature truncated to 63 bytes.',
      fragment: encodeFragment({ cbor: good, signature: goodSignature.subarray(0, 63) }),
      error: 'signature_bad_length',
    },
    {
      name: 'unknown-issuer-key',
      description: 'Key ID not in the key list.',
      fragment: await fragment(unknownKeyRecord),
      error: 'unknown_key',
    },
    {
      name: 'base64url-standard-alphabet',
      description: 'Record uses "+" from the standard base64 alphabet.',
      fragment: `${encoded.slice(0, 4)}+${encoded.slice(5)}.${sig}`,
      error: 'base64url_invalid',
    },
    {
      name: 'base64url-padding',
      description: 'Signature with "=" padding.',
      fragment: `${encoded}.${sig}==`,
      error: 'base64url_invalid',
    },
    {
      name: 'base64url-trailing-bits',
      description: 'Last signature character has non-zero unused bits.',
      fragment: `${encoded}.${sig.slice(0, -1)}${nextChar(sig.at(-1)!)}`,
      error: 'base64url_invalid',
    },
    {
      name: 'base64url-impossible-length',
      description: 'Record part has length 4n + 1.',
      fragment: `AAAAA.${sig}`,
      error: 'base64url_invalid',
    },
    {
      name: 'fragment-without-dot',
      description: 'Fragment has no "." separator.',
      fragment: encoded + sig,
      error: 'url_malformed',
    },
    {
      name: 'fragment-three-parts',
      description: 'Fragment has two "." separators.',
      fragment: `${encoded}.${sig}.${sig}`,
      error: 'url_malformed',
    },
  )
  return out
}

function swap(entries: readonly Entry[], a: string, b: string): Entry[] {
  const out = [...entries]
  const i = out.findIndex(([k]) => k === a)
  const j = out.findIndex(([k]) => k === b)
  ;[out[i], out[j]] = [out[j]!, out[i]!]
  return out
}

function float64(value: number): Uint8Array {
  const out = new Uint8Array(9)
  out[0] = 0xfb
  new DataView(out.buffer).setFloat64(1, value)
  return out
}

// Signature length 64 leaves 4 unused bits in the last character; the next character sets one.
function nextChar(char: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  return alphabet[alphabet.indexOf(char) + 1]!
}

function nameVectors(): NameVector[] {
  const inputs = [
    'Ada Lovelace',
    '  Ada \t\n Lovelace  ',
    'ADA LOVELACE',
    'Ada\u00a0Lovelace',
    '\ufeffAda Lovelace\u3000',
    'Zoe\u0308 Saldan\u0303a',
    'Zoë Saldaña',
    'İstanbul Öğrenci',
    'ΟΔΥΣΣΕΥΣ',
    'अनन्या शर्मा',
    'Straße',
  ]
  return inputs.map((input, i) => {
    const salt = fixed(`name-salt:${i}`, 8)
    return {
      input,
      normalised: normaliseName(input),
      salt: toHex(salt),
      hash: toHex(hashName(input, salt)),
    }
  })
}

function shortIdVectors(): ShortIdVector[] {
  const inputs = [
    '0123-4567',
    'abcd-efgh',
    'ABCDEFGH',
    ' abcd efgh ',
    'oiL1-0000',
    'ABCD-EFG',
    'ABCD-EFGU',
    'ABCD-EFG!',
  ]
  return inputs.map((input) => {
    const parsed = parseShortId(input)
    return { input, parsed: parsed.ok ? parsed.value : null }
  })
}
