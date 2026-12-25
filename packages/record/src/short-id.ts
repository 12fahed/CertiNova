import { ErrorCode, fail, ok, type Result } from './errors.ts'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const SHORT_ID_BYTES = 5
const SHORT_ID_CHARS = 8

/** Crockford base32 of the first 5 bytes of the certificate ID, as `XXXX-XXXX`. */
export function shortId(id: Uint8Array): string {
  if (id.length < SHORT_ID_BYTES)
    throw new RangeError(`ID must have at least ${SHORT_ID_BYTES} bytes`)
  // 40 bits fit exactly in 8 five-bit symbols and safely in a double.
  let value = 0
  for (let i = 0; i < SHORT_ID_BYTES; i++) value = value * 256 + id[i]!
  let out = ''
  for (let i = SHORT_ID_CHARS - 1; i >= 0; i--) out += ALPHABET[Math.floor(value / 32 ** i) % 32]
  return format(out)
}

/** Normalises typed input: case-insensitive, I/L→1, O→0, hyphens and spaces ignored. */
export function parseShortId(input: string): Result<string> {
  const chars = input
    .replace(/[\s-]+/gu, '')
    .toUpperCase()
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
  if (chars.length !== SHORT_ID_CHARS || [...chars].some((char) => !ALPHABET.includes(char))) {
    return fail(ErrorCode.ShortIdInvalid, 'short ID must be 8 Crockford base32 characters')
  }
  return ok(format(chars))
}

export function shortIdMatches(id: Uint8Array, input: string): boolean {
  const parsed = parseShortId(input)
  return parsed.ok && parsed.value === shortId(id)
}

function format(chars: string): string {
  return `${chars.slice(0, 4)}-${chars.slice(4)}`
}
