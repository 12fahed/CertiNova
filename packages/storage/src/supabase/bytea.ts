import { StorageError } from '../errors.ts'

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

/** PostgREST sends and takes `bytea` as hex text: `\x0a1b…`. */
export function bytesToBytea(bytes: Uint8Array): string {
  let out = '\\x'
  for (const byte of bytes) out += HEX[byte]
  return out
}

export function byteaToBytes(value: string): Uint8Array {
  if (
    !value.startsWith('\\x') ||
    value.length % 2 !== 0 ||
    !/^[0-9a-fA-F]*$/.test(value.slice(2))
  ) {
    throw new StorageError('internal', 'Unexpected bytea value from the server')
  }
  const out = new Uint8Array((value.length - 2) / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(value.slice(2 + i * 2, 4 + i * 2), 16)
  return out
}

export function optionalBytea(bytes: Uint8Array | null | undefined): string | null {
  return bytes == null ? null : bytesToBytea(bytes)
}

export function optionalBytes(value: string | null): Uint8Array | null {
  return value === null ? null : byteaToBytes(value)
}
