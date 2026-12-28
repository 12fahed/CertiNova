import { DirectoryError, type PublicKeyInfo } from '@certinova/directory-client'
import {
  base64UrlEncode,
  createSeedSigner,
  deriveKeyId,
  encodeFragment,
  signRecord,
  signRevocationList,
  type CertificateRecord,
  type Signer,
} from '@certinova/record'
import { crc32 } from '@certinova/record/png'
import type { PublicDirectory } from '@/lib/check.ts'
import { toHex } from '@/lib/hex.ts'

// Deterministic, low-entropy keys: never real secrets.
export const issuer = createSeedSigner(new Uint8Array(32).fill(1))
export const stranger = createSeedSigner(new Uint8Array(32).fill(2))
export const directorySigner = createSeedSigner(new Uint8Array(32).fill(3))
export const otherDirectory = createSeedSigner(new Uint8Array(32).fill(4))

export const ISSUER_KEY_ID = toHex(deriveKeyId(issuer.publicKey))
/** 2026-12-27 */
export const TODAY = 20814

export function record(overrides: Partial<CertificateRecord> = {}): CertificateRecord {
  return {
    version: 1,
    id: new Uint8Array(16).fill(0x11),
    keyId: deriveKeyId(issuer.publicKey),
    issuedOn: TODAY - 10,
    recipient: { kind: 'name', name: 'Ada Lovelace' },
    project: 'Introduction to Computing',
    fields: { course: 'Analytical Engines' },
    sample: false,
    ...overrides,
  }
}

export async function signed(
  overrides: Partial<CertificateRecord> = {},
  signer: Signer = issuer,
): Promise<{ fragment: string; record: CertificateRecord }> {
  const value = record({ keyId: deriveKeyId(signer.publicKey), ...overrides })
  const result = await signRecord(value, signer)
  return { fragment: encodeFragment(result), record: value }
}

export function keyInfo(overrides: Partial<PublicKeyInfo> = {}): PublicKeyInfo {
  return {
    keyId: ISSUER_KEY_ID,
    publicKey: base64UrlEncode(issuer.publicKey),
    status: 'active',
    createdOn: TODAY - 100,
    retiredOn: null,
    compromisedFrom: null,
    issuer: { id: 'team', name: 'Babbage Institute', domains: ['babbage.example'] },
    ...overrides,
  }
}

export interface FakeDirectoryOptions {
  readonly keys?: readonly PublicKeyInfo[]
  readonly revoked?: readonly Uint8Array[]
  readonly listSigner?: Signer
  /** Fail every call like a network error, or with an HTTP status. */
  readonly fail?: number
  readonly failLists?: boolean
  /** The revocation list's sequence number. */
  readonly sequence?: number
}

export function fakeDirectory(options: FakeDirectoryOptions = {}) {
  const requests: string[] = []
  const keys = new Map((options.keys ?? [keyInfo()]).map((key) => [key.keyId, key]))
  const error = () =>
    options.fail === 0 || options.fail === undefined
      ? new DirectoryError(0, 'network_error', 'offline')
      : new DirectoryError(options.fail, 'http_error', 'down')
  const directory: PublicDirectory = {
    async lookupKey(keyId) {
      requests.push(`key ${keyId}`)
      if (options.fail !== undefined) throw error()
      return keys.get(keyId) ?? null
    },
    async revocationList(keyId) {
      requests.push(`revocations ${keyId}`)
      if (options.fail !== undefined || options.failLists) throw error()
      const key = keys.get(keyId)
      if (!key) return null
      return signRevocationList(
        {
          keyId: Uint8Array.from(key.keyId.match(/../g)!, (byte) => Number.parseInt(byte, 16)),
          sequence: options.sequence ?? 1,
          issuedAt: TODAY * 86_400,
          ids: options.revoked ?? [],
        },
        options.listSigner ?? directorySigner,
      )
    },
  }
  return { directory, requests }
}

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** 1×1 white greyscale PNG. */
export function tinyPng(): Uint8Array {
  const ihdr = Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0)
  const idat = Uint8Array.of(
    0x78,
    0x01,
    0x01,
    0x02,
    0x00,
    0xfd,
    0xff,
    0x00,
    0xff,
    0x01,
    0x01,
    0x01,
    0x00,
  )
  const parts = [
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

/** A small PDF with the verify link in its Info dictionary, as the exporter writes it. */
export function pdfWithLink(url: string | null): Uint8Array {
  const info = url ? `<< /Title (Certificate) /CertiNovaRecord (${url}) >>` : '<< /Title (x) >>'
  return new TextEncoder().encode(
    `%PDF-1.7\n1 0 obj\n${info}\nendobj\ntrailer\n<< /Info 1 0 R >>\n%%EOF\n`,
  )
}
