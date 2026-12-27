import { parseVerifyUrl } from '@certinova/record'

/** The record part of a location hash, without the `#`, or null when there is none. */
export function readRecordFragment(hash: string): string | null {
  const value = hash.startsWith('#') ? hash.slice(1) : hash
  return value.length > 0 ? value : null
}

/**
 * The fragment of a pasted, scanned or embedded verify link: a full URL, `#fragment` or a bare
 * fragment. Returns null when the text cannot be a verify link at all.
 */
export function fragmentFromLink(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  const hash = text.indexOf('#')
  if (hash === -1) return /[/:]/.test(text) || !text.includes('.') ? null : text
  return readRecordFragment(text.slice(hash))
}

/** True when the text parses as `<record>.<signature>`, before any decoding of the record. */
export function looksLikeVerifyLink(input: string): boolean {
  const fragment = fragmentFromLink(input)
  return fragment !== null && parseVerifyUrl(fragment).ok
}

/** This page's URL for a fragment. Used for Copy link, LinkedIn and the redrawn QR code. */
export function pageUrlFor(fragment: string, location: Pick<Location, 'origin' | 'pathname'>) {
  return `${location.origin}${location.pathname}#${fragment}`
}
