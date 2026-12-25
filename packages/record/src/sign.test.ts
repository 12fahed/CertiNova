import { describe, expect, it } from 'vitest'
import { fromHex, toHex } from './bytes.ts'
import { RecordError } from './errors.ts'
import { fixed, keyId, otherSigner, sampleRecord, signer } from './test-fixtures.ts'
import {
  createSeedSigner,
  deriveKeyId,
  signRecord,
  signingMessage,
  verifySignedRecord,
  type Signer,
} from './sign.ts'

describe('signing', () => {
  it('derives the RFC 8032 public key from a seed', () => {
    // RFC 8032 §7.1 test 1.
    const rfc = createSeedSigner(
      fromHex('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60'),
    )
    expect(toHex(rfc.publicKey)).toBe(
      'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    )
  })

  it('signs the prefixed CBOR and verifies', async () => {
    const signed = await signRecord(sampleRecord(), signer)
    expect(new TextDecoder().decode(signingMessage(signed.cbor).subarray(0, 13))).toBe(
      'certinova:v1:',
    )
    const result = verifySignedRecord(signed.cbor, signed.signature, signer.publicKey)
    expect(result).toEqual({ ok: true, value: sampleRecord() })
  })

  it('derives the key ID from SHA-256 of the public key', () => {
    expect(keyId).toHaveLength(8)
    expect(deriveKeyId(signer.publicKey)).toEqual(keyId)
    expect(() => deriveKeyId(new Uint8Array(31))).toThrow(RecordError)
  })

  it('refuses to sign a record for another key', async () => {
    await expect(signRecord(sampleRecord(), otherSigner)).rejects.toMatchObject({
      code: 'key_id_mismatch',
    })
  })

  it('accepts any Signer implementation', async () => {
    const calls: Uint8Array[] = []
    const wrapped: Signer = {
      publicKey: signer.publicKey,
      sign: async (message) => {
        calls.push(message)
        return signer.sign(message)
      },
    }
    const signed = await signRecord(sampleRecord(), wrapped)
    expect(calls).toHaveLength(1)
    expect(verifySignedRecord(signed.cbor, signed.signature, signer.publicKey).ok).toBe(true)
  })

  it('rejects a signer that returns a bad signature', async () => {
    const broken: Signer = { publicKey: signer.publicKey, sign: async () => new Uint8Array(10) }
    await expect(signRecord(sampleRecord(), broken)).rejects.toMatchObject({
      code: 'signature_bad_length',
    })
  })

  it('reports verification failures without throwing', async () => {
    const { cbor, signature } = await signRecord(sampleRecord(), signer)
    const tampered = cbor.slice()
    tampered[tampered.length - 1] = tampered.at(-1)! ^ 1
    const badSig = signature.slice()
    badSig[40] = badSig[40]! ^ 1
    const code = (result: { ok: boolean; code?: string }) => (result.ok ? 'ok' : result.code)
    expect(code(verifySignedRecord(tampered, signature, signer.publicKey))).toBe(
      'signature_invalid',
    )
    expect(code(verifySignedRecord(cbor, badSig, signer.publicKey))).toBe('signature_invalid')
    expect(code(verifySignedRecord(cbor, signature, otherSigner.publicKey))).toBe('key_id_mismatch')
    expect(code(verifySignedRecord(cbor, signature.subarray(1), signer.publicKey))).toBe(
      'signature_bad_length',
    )
    expect(code(verifySignedRecord(cbor, signature, new Uint8Array(31)))).toBe('public_key_invalid')
    expect(code(verifySignedRecord(fixed('junk', 4), signature, signer.publicKey))).not.toBe('ok')
  })
})
