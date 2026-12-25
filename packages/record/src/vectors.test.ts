import { describe, expect, it } from 'vitest'
import { generateVectors } from '../scripts/vectors.ts'
import vectors from '../test-vectors/v1.json'
import { fromHex, toHex } from './bytes.ts'
import {
  ERROR_CODES,
  buildVerifyUrl,
  checkUrlSize,
  decodeRecord,
  encodeRecord,
  hashName,
  matchesName,
  normaliseName,
  parseShortId,
  shortId,
  verifyRecordUrl,
  type ErrorCode,
} from './index.ts'

const keysById = new Map(vectors.keys.map((key) => [key.keyId, fromHex(key.publicKey)]))
const resolve = (keyId: Uint8Array) => keysById.get(toHex(keyId))

describe('test vectors v1', () => {
  it('match the generator output', async () => {
    expect(JSON.parse(JSON.stringify(await generateVectors()))).toEqual(vectors)
  })

  it('use only known error codes, and cover each case once', () => {
    const names = [...vectors.valid, ...vectors.invalid].map((vector) => vector.name)
    expect(new Set(names).size).toBe(names.length)
    for (const vector of vectors.invalid) expect(ERROR_CODES).toContain(vector.error)
  })

  describe.each(vectors.valid)('valid: $name', (vector) => {
    it('verifies and decodes to the listed record', async () => {
      const result = await verifyRecordUrl(vector.url, resolve)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(toHex(encodeRecord(result.value))).toBe(vector.cbor)
      expect(shortId(result.value.id)).toBe(vector.shortId)
      expect(toHex(result.value.id)).toBe(vector.record.id)
    })

    it('rebuilds the same URL', () => {
      const cbor = fromHex(vector.cbor)
      const url = buildVerifyUrl(vectors.verifyOrigin, {
        cbor,
        signature: fromHex(vector.signature),
      })
      expect(url).toBe(vector.url)
      expect(checkUrlSize(url)).toBe(vector.urlSize)
    })

    it('matches typed names', () => {
      const decoded = decodeRecord(fromHex(vector.cbor))
      if (!decoded.ok) throw new Error(decoded.message)
      const extra = vector as { matchingNames?: string[]; nonMatchingNames?: string[] }
      for (const name of extra.matchingNames ?? [])
        expect(matchesName(decoded.value, name)).toBe(true)
      for (const name of extra.nonMatchingNames ?? []) {
        expect(matchesName(decoded.value, name)).toBe(false)
      }
    })
  })

  it.each(vectors.invalid)('invalid: $name → $error', async (vector) => {
    const result = await verifyRecordUrl(vector.fragment, resolve)
    expect(result.ok ? 'ok' : result.code).toBe(vector.error as ErrorCode)
  })

  it.each(vectors.names)('name hash: $input', (vector) => {
    expect(normaliseName(vector.input)).toBe(vector.normalised)
    expect(toHex(hashName(vector.input, fromHex(vector.salt)))).toBe(vector.hash)
  })

  it.each(vectors.shortIds)('short ID input: $input', (vector) => {
    const parsed = parseShortId(vector.input)
    expect(parsed.ok ? parsed.value : null).toBe(vector.parsed)
  })
})
