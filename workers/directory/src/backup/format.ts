// The encrypted backup file (`.cnbak`), version 1. Self-contained Web Crypto only, so the Worker
// (encrypt) and the Node restore script (decrypt) share it. Layout in README.md, "Backups".

export const MAGIC = new Uint8Array([0x43, 0x4e, 0x42, 0x4b]) // "CNBK"
export const FORMAT_VERSION = 1
export const DEFAULT_CHUNK_SIZE = 1024 * 1024
export const MAX_CHUNK_SIZE = 16 * 1024 * 1024
const TAG_BYTES = 16
const KEY_ID_BYTES = 8
const SALT_BYTES = 16
const INFO = 'certinova:backup:v1'
type Bytes = Uint8Array<ArrayBuffer>

/** The same bytes on a plain ArrayBuffer, as Web Crypto's types want. Copies only if needed. */
const own = (bytes: Uint8Array): Bytes =>
  bytes.buffer instanceof ArrayBuffer ? (bytes as Bytes) : new Uint8Array(bytes)

const FIXED_HEADER = MAGIC.length + 1 + KEY_ID_BYTES + 32 + SALT_BYTES + 8 + 4 + 1

export interface BackupHeader {
  readonly version: number
  /** SHA-256 of the operator's raw public key, first 8 bytes. Tells keys apart, not secret. */
  readonly keyId: Uint8Array
  readonly ephemeralPublicKey: Uint8Array
  readonly salt: Uint8Array
  /** Unix ms. */
  readonly created: number
  readonly chunkSize: number
  readonly database: string
}

export class BackupFormatError extends Error {
  override readonly name = 'BackupFormatError'
}

const utf8 = new TextEncoder()

export function encodeHeader(header: BackupHeader): Uint8Array {
  const name = utf8.encode(header.database)
  if (name.length < 1 || name.length > 255) throw new RangeError('database name length')
  const out = new Uint8Array(FIXED_HEADER + name.length)
  const view = new DataView(out.buffer)
  let at = 0
  out.set(MAGIC, at)
  at += MAGIC.length
  out[at++] = header.version
  out.set(header.keyId, at)
  at += KEY_ID_BYTES
  out.set(header.ephemeralPublicKey, at)
  at += 32
  out.set(header.salt, at)
  at += SALT_BYTES
  view.setBigUint64(at, BigInt(header.created))
  at += 8
  view.setUint32(at, header.chunkSize)
  at += 4
  out[at++] = name.length
  out.set(name, at)
  return out
}

/** Reads the header at the start of a backup file. Returns it and its length in bytes. */
export function decodeHeader(file: Uint8Array): { header: BackupHeader; length: number } {
  if (file.length < FIXED_HEADER || !MAGIC.every((byte, i) => file[i] === byte)) {
    throw new BackupFormatError('not a CertiNova backup file')
  }
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  let at = MAGIC.length
  const version = file[at++]!
  if (version !== FORMAT_VERSION) {
    throw new BackupFormatError(`unsupported backup format version ${version}`)
  }
  const keyId = file.slice(at, at + KEY_ID_BYTES)
  at += KEY_ID_BYTES
  const ephemeralPublicKey = file.slice(at, at + 32)
  at += 32
  const salt = file.slice(at, at + SALT_BYTES)
  at += SALT_BYTES
  const created = Number(view.getBigUint64(at))
  at += 8
  const chunkSize = view.getUint32(at)
  at += 4
  const nameLength = file[at++]!
  if (chunkSize < 1 || chunkSize > MAX_CHUNK_SIZE || nameLength < 1) {
    throw new BackupFormatError('the backup header is damaged')
  }
  if (file.length < at + nameLength) throw new BackupFormatError('the backup is truncated')
  const database = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(
    file.subarray(at, at + nameLength),
  )
  return {
    header: { version, keyId, ephemeralPublicKey, salt, created, chunkSize, database },
    length: at + nameLength,
  }
}

/** 7 zero bytes, the chunk index (u32 big-endian), then 1 on the last chunk and 0 otherwise. */
export function chunkNonce(index: number, last: boolean): Uint8Array {
  const nonce = new Uint8Array(12)
  new DataView(nonce.buffer).setUint32(7, index)
  nonce[11] = last ? 1 : 0
  return nonce
}

export async function publicKeyId(publicKey: Uint8Array): Promise<Uint8Array> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', own(publicKey)))
  return digest.slice(0, KEY_ID_BYTES)
}

// Typed loosely: Workers and Node type the X25519 `public` member differently.
const x25519 = (peer: CryptoKey) =>
  ({ name: 'X25519', public: peer }) as unknown as Parameters<typeof crypto.subtle.deriveBits>[0]

/** HKDF-SHA-256 over the X25519 secret; info binds both public keys. */
async function chunkKey(
  shared: ArrayBuffer,
  salt: Uint8Array,
  ephemeralPublicKey: Uint8Array,
  recipientPublicKey: Uint8Array,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const info = concat([utf8.encode(INFO), ephemeralPublicKey, recipientPublicKey])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: own(salt), info: own(info) },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage],
  )
}

export interface EncryptOptions {
  /** The operator's raw 32-byte X25519 public key. */
  readonly recipientPublicKey: Uint8Array
  readonly database: string
  readonly created: number
  readonly chunkSize?: number
}

/**
 * Encrypts a stream for the operator's public key with a fresh ephemeral key. Yields the
 * header, then each chunk. Memory stays at about one chunk.
 */
export async function* encryptBackup(
  source: AsyncIterable<Uint8Array | string>,
  options: EncryptOptions,
): AsyncGenerator<Uint8Array> {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > MAX_CHUNK_SIZE) {
    throw new RangeError('chunk size')
  }
  if (options.recipientPublicKey.length !== 32) throw new RangeError('public key length')
  const recipient = await crypto.subtle.importKey(
    'raw',
    own(options.recipientPublicKey),
    { name: 'X25519' },
    false,
    [],
  )
  const ephemeral = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair
  const ephemeralPublicKey = new Uint8Array(
    (await crypto.subtle.exportKey('raw', ephemeral.publicKey)) as ArrayBuffer,
  )
  const shared = await crypto.subtle.deriveBits(x25519(recipient), ephemeral.privateKey, 256)
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const key = await chunkKey(
    shared,
    salt,
    ephemeralPublicKey,
    options.recipientPublicKey,
    'encrypt',
  )
  const header = encodeHeader({
    version: FORMAT_VERSION,
    keyId: await publicKeyId(options.recipientPublicKey),
    ephemeralPublicKey,
    salt,
    created: options.created,
    chunkSize,
    database: options.database,
  })
  yield header

  const seal = async (plain: Uint8Array, index: number, last: boolean) =>
    new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: own(chunkNonce(index, last)), additionalData: own(header) },
        key,
        own(plain),
      ),
    )

  let buffer = new Uint8Array(chunkSize)
  let filled = 0
  let index = 0
  for await (const piece of source) {
    let bytes = typeof piece === 'string' ? utf8.encode(piece) : piece
    while (bytes.length > 0) {
      // A full buffer is sealed only once more data shows it is not the last chunk.
      if (filled === chunkSize) {
        yield await seal(buffer, index++, false)
        buffer = new Uint8Array(chunkSize)
        filled = 0
      }
      const take = Math.min(chunkSize - filled, bytes.length)
      buffer.set(bytes.subarray(0, take), filled)
      filled += take
      bytes = bytes.subarray(take)
    }
  }
  yield await seal(buffer.subarray(0, filled), index, true)
}

export interface DecryptKey {
  readonly privateKey: CryptoKey
  /** The matching raw public key. */
  readonly publicKey: Uint8Array
}

/** Decrypts a whole backup. Throws BackupFormatError on a wrong key, damage or tampering. */
export async function decryptBackup(
  file: Uint8Array,
  { privateKey, publicKey }: DecryptKey,
): Promise<{ header: BackupHeader; plaintext: Uint8Array }> {
  const { header, length } = decodeHeader(file)
  const expected = await publicKeyId(publicKey)
  if (!expected.every((byte, i) => header.keyId[i] === byte)) {
    throw new BackupFormatError(
      `this backup was made for another key (key ID ${hex(header.keyId)}, yours is ${hex(expected)})`,
    )
  }
  const headerBytes = own(file.slice(0, length))
  const ephemeral = await crypto.subtle.importKey(
    'raw',
    own(header.ephemeralPublicKey),
    { name: 'X25519' },
    false,
    [],
  )
  let shared: ArrayBuffer
  try {
    shared = await crypto.subtle.deriveBits(x25519(ephemeral), privateKey, 256)
  } catch {
    throw new BackupFormatError('the backup header is damaged')
  }
  const key = await chunkKey(shared, header.salt, header.ephemeralPublicKey, publicKey, 'decrypt')

  const sealed = header.chunkSize + TAG_BYTES
  const parts: Uint8Array[] = []
  let at = length
  let index = 0
  for (;;) {
    const remaining = file.length - at
    if (remaining < TAG_BYTES) throw new BackupFormatError('the backup is truncated')
    const last = remaining <= sealed
    const size = last ? remaining : sealed
    try {
      parts.push(
        new Uint8Array(
          await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: own(chunkNonce(index, last)), additionalData: headerBytes },
            key,
            own(file.subarray(at, at + size)),
          ),
        ),
      )
    } catch {
      throw new BackupFormatError(
        `the backup is damaged or was changed: chunk ${index} failed authentication`,
      )
    }
    at += size
    index++
    if (last) break
  }
  return { header, plaintext: concat(parts) }
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Strict base64url without padding. */
export function decodeBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) {
    throw new BackupFormatError('not base64url')
  }
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
