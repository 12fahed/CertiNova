import { base64UrlDecode } from '@certinova/record'

const HEX = /^[0-9a-f]*$/

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Lower-case hex only, so each value has one text form. */
export function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !HEX.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function isHex(value: string, bytes: number): boolean {
  return value.length === bytes * 2 && HEX.test(value)
}

/** Strict base64url (no padding) of an exact length, or null. */
export function decodeBase64Url(text: string, length: number): Uint8Array | null {
  try {
    const bytes = base64UrlDecode(text)
    return bytes.length === length ? bytes : null
  } catch {
    return null
  }
}

export async function sha256(data: Uint8Array | string): Promise<Uint8Array> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}
