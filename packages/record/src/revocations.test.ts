import { describe, expect, it } from 'vitest'
import { compareBytes, concatBytes, utf8Encode } from './bytes.ts'
import { decodeCbor, encodeCbor, type CborMap, type CborValue } from './cbor.ts'
import { ErrorCode } from './errors.ts'
import {
  REVOCATION_SIGNATURE_PREFIX,
  encodeRevocationList,
  signRevocationList,
  verifyRevocationList,
  type RevocationList,
} from './revocations.ts'
import { deriveKeyId } from './sign.ts'
import { fixed, keyId, otherSigner, signer } from './test-fixtures.ts'

const directory = otherSigner
const ids = [fixed('cert:b', 16), fixed('cert:a', 16), fixed('cert:c', 16)]
const list: RevocationList = { keyId, sequence: 3, issuedAt: 1_798_000_000, ids }

async function envelopeParts(bytes: Uint8Array): Promise<{ cbor: Uint8Array; sig: Uint8Array }> {
  const map = decodeCbor(bytes) as CborMap
  return { cbor: map.get('l') as Uint8Array, sig: map.get('s') as Uint8Array }
}

async function resign(listMap: Map<string, CborValue>): Promise<Uint8Array> {
  const cbor = encodeCbor(listMap)
  const sig = await directory.sign(concatBytes(utf8Encode(REVOCATION_SIGNATURE_PREFIX), cbor))
  return encodeCbor(
    new Map<string, CborValue>([
      ['l', cbor],
      ['s', sig],
    ]),
  )
}

function validListMap(): Map<string, CborValue> {
  return new Map(
    decodeCbor(encodeRevocationList(list, deriveKeyId(directory.publicKey))) as CborMap,
  )
}

describe('revocation lists', () => {
  it('round-trips a signed list with sorted IDs', async () => {
    const bytes = await signRevocationList(list, directory)
    const result = verifyRevocationList(bytes, directory.publicKey, { keyId })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.ids).toEqual([...ids].sort(compareBytes))
    expect(result.value.sequence).toBe(3)
    expect(result.value.issuedAt).toBe(1_798_000_000)
    expect(result.value.signerKeyId).toEqual(deriveKeyId(directory.publicKey))
    expect(result.value.has(fixed('cert:a', 16))).toBe(true)
    expect(result.value.has(fixed('cert:z', 16))).toBe(false)
  })

  it('signs deterministic bytes over the domain-separated message', async () => {
    const first = await signRevocationList(list, directory)
    const second = await signRevocationList({ ...list, ids: [...ids].reverse() }, directory)
    expect(first).toEqual(second)
    const { cbor } = await envelopeParts(first)
    expect(encodeCbor(decodeCbor(cbor))).toEqual(cbor)
  })

  it('accepts an empty list', async () => {
    const bytes = await signRevocationList({ ...list, ids: [] }, directory)
    const result = verifyRevocationList(bytes, [signer.publicKey, directory.publicKey])
    expect(result.ok && result.value.ids.length).toBe(0)
  })

  it('rejects a list signed by a key that is not pinned', async () => {
    const bytes = await signRevocationList(list, signer)
    expect(verifyRevocationList(bytes, directory.publicKey)).toMatchObject({
      ok: false,
      code: ErrorCode.RevocationsUnknownSigner,
    })
  })

  it('rejects a tampered list', async () => {
    const { cbor, sig } = await envelopeParts(await signRevocationList(list, directory))
    const map = new Map(decodeCbor(cbor) as CborMap)
    map.set('s', 4)
    const tampered = encodeCbor(
      new Map<string, CborValue>([
        ['l', encodeCbor(map)],
        ['s', sig],
      ]),
    )
    expect(verifyRevocationList(tampered, directory.publicKey)).toMatchObject({
      ok: false,
      code: ErrorCode.SignatureInvalid,
    })
  })

  it('rejects a signature over the bare list', async () => {
    const cbor = encodeRevocationList(list, deriveKeyId(directory.publicKey))
    const sig = await directory.sign(cbor)
    const bytes = encodeCbor(
      new Map<string, CborValue>([
        ['l', cbor],
        ['s', sig],
      ]),
    )
    expect(verifyRevocationList(bytes, directory.publicKey)).toMatchObject({
      code: ErrorCode.SignatureInvalid,
    })
  })

  it('rejects a list for another key', async () => {
    const bytes = await signRevocationList(list, directory)
    expect(
      verifyRevocationList(bytes, directory.publicKey, { keyId: fixed('k', 8) }),
    ).toMatchObject({ code: ErrorCode.KeyIdMismatch })
  })

  it('rejects unsorted, duplicate and badly sized IDs', async () => {
    const unsorted = validListMap()
    const sorted = [...ids].sort(compareBytes)
    unsorted.set('r', concatBytes(sorted[1]!, sorted[0]!))
    const duplicate = validListMap()
    duplicate.set('r', concatBytes(sorted[0]!, sorted[0]!))
    const short = validListMap()
    short.set('r', new Uint8Array(15))
    for (const map of [unsorted, duplicate, short]) {
      expect(verifyRevocationList(await resign(map), directory.publicKey)).toMatchObject({
        code: ErrorCode.RevocationsInvalid,
      })
    }
  })

  it('rejects unknown keys and other versions', async () => {
    const extra = validListMap()
    extra.set('x', 1)
    expect(verifyRevocationList(await resign(extra), directory.publicKey)).toMatchObject({
      code: ErrorCode.RevocationsInvalid,
    })
    const v2 = validListMap()
    v2.set('v', 2)
    expect(verifyRevocationList(await resign(v2), directory.publicKey)).toMatchObject({
      code: ErrorCode.RevocationsBadVersion,
    })
  })

  it('rejects malformed envelopes without throwing', async () => {
    expect(verifyRevocationList(new Uint8Array([0xa1]), directory.publicKey)).toMatchObject({
      code: ErrorCode.CborTruncated,
    })
    expect(verifyRevocationList(encodeCbor(5), directory.publicKey)).toMatchObject({
      code: ErrorCode.RevocationsInvalid,
    })
    const { cbor } = await envelopeParts(await signRevocationList(list, directory))
    const badSig = encodeCbor(
      new Map<string, CborValue>([
        ['l', cbor],
        ['s', new Uint8Array(10)],
      ]),
    )
    expect(verifyRevocationList(badSig, directory.publicKey)).toMatchObject({
      code: ErrorCode.SignatureBadLength,
    })
  })

  it('refuses to encode invalid input', () => {
    const signerKeyId = deriveKeyId(directory.publicKey)
    expect(() => encodeRevocationList({ ...list, ids: [ids[0]!, ids[0]!] }, signerKeyId)).toThrow()
    expect(() => encodeRevocationList({ ...list, ids: [new Uint8Array(3)] }, signerKeyId)).toThrow()
    expect(() => encodeRevocationList({ ...list, keyId: new Uint8Array(3) }, signerKeyId)).toThrow()
  })
})
