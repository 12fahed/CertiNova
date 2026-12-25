// Dependency-free extraction of the verify URL from a PDF, plus the XMP packet the writer embeds.
// The writer stores the URL twice: in an uncompressed XMP metadata stream and in the Info
// dictionary under /CertiNovaRecord. We scan raw bytes for both; see SPEC.md §10.2.
import { indexOfBytes, utf8DecodeStrict, utf8Encode } from './bytes.ts'
import { ErrorCode, fail, ok, type Result } from './errors.ts'

export const PDF_INFO_KEY = 'CertiNovaRecord'
export const XMP_NAMESPACE = 'urn:certinova:xmp:1#'
export const XMP_PREFIX = 'certinova'
export const XMP_PROPERTY = 'record'

const XMP_OPEN = utf8Encode(`<${XMP_PREFIX}:${XMP_PROPERTY}>`)
const XMP_CLOSE = utf8Encode(`</${XMP_PREFIX}:${XMP_PROPERTY}>`)
const INFO_NAME = utf8Encode(`/${PDF_INFO_KEY}`)
const PRINTABLE_ASCII = /^[\x20-\x7e]+$/
const PDF_WHITESPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20])
const PDF_DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25])

/** XMP packet (UTF-8) carrying the URL. Store it as an uncompressed /Metadata stream. */
export function buildXmpPacket(url: string): string {
  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    `<rdf:Description rdf:about="" xmlns:${XMP_PREFIX}="${XMP_NAMESPACE}">`,
    `<${XMP_PREFIX}:${XMP_PROPERTY}>${escapeXml(url)}</${XMP_PREFIX}:${XMP_PROPERTY}>`,
    '</rdf:Description>',
    '</rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n')
}

/**
 * Finds every copy of the URL in the file. All copies must agree; an incremental update that
 * repeats the same value is fine.
 */
export function extractFromPdf(pdf: Uint8Array): Result<string> {
  const found = new Set<string>()
  for (const value of [...xmpValues(pdf), ...infoValues(pdf)]) {
    if (value === undefined || !PRINTABLE_ASCII.test(value)) {
      return fail(ErrorCode.EmbedInvalid, 'embedded record is not printable ASCII')
    }
    found.add(value)
  }
  if (found.size === 0) return fail(ErrorCode.EmbedNotFound, 'no CertiNova record in PDF')
  if (found.size > 1) return fail(ErrorCode.EmbedMultiple, 'PDF holds conflicting records')
  return ok([...found][0]!)
}

function* xmpValues(pdf: Uint8Array): Generator<string | undefined> {
  for (let at = indexOfBytes(pdf, XMP_OPEN); at !== -1; at = indexOfBytes(pdf, XMP_OPEN, at + 1)) {
    const start = at + XMP_OPEN.length
    const end = indexOfBytes(pdf, XMP_CLOSE, start)
    if (end === -1) {
      yield undefined
      return
    }
    const text = utf8DecodeStrict(pdf.subarray(start, end))
    yield text === undefined ? undefined : unescapeXml(text.trim())
  }
}

function* infoValues(pdf: Uint8Array): Generator<string | undefined> {
  for (
    let at = indexOfBytes(pdf, INFO_NAME);
    at !== -1;
    at = indexOfBytes(pdf, INFO_NAME, at + 1)
  ) {
    let pos = at + INFO_NAME.length
    // The name must end here, otherwise it is a longer name with our key as prefix.
    if (pos < pdf.length && !PDF_WHITESPACE.has(pdf[pos]!) && !PDF_DELIMITERS.has(pdf[pos]!))
      continue
    while (pos < pdf.length && PDF_WHITESPACE.has(pdf[pos]!)) pos++
    if (pdf[pos] === 0x28) yield decodeTextString(readLiteralString(pdf, pos + 1))
    else if (pdf[pos] === 0x3c) yield decodeTextString(readHexString(pdf, pos + 1))
    else yield undefined
  }
}

const ESCAPES: Readonly<Record<number, number>> = {
  0x6e: 0x0a, // n
  0x72: 0x0d, // r
  0x74: 0x09, // t
  0x62: 0x08, // b
  0x66: 0x0c, // f
  0x28: 0x28,
  0x29: 0x29,
  0x5c: 0x5c,
}

// PDF 32000-1 §7.3.4.2 literal string, starting after the opening parenthesis.
function readLiteralString(pdf: Uint8Array, start: number): Uint8Array | undefined {
  const out: number[] = []
  let depth = 1
  for (let pos = start; pos < pdf.length; pos++) {
    const byte = pdf[pos]!
    if (byte === 0x5c) {
      const next = pdf[++pos]
      if (next === undefined) return undefined
      if (next >= 0x30 && next <= 0x37) {
        let code = next - 0x30
        for (let n = 0; n < 2 && pdf[pos + 1]! >= 0x30 && pdf[pos + 1]! <= 0x37; n++) {
          code = code * 8 + pdf[++pos]! - 0x30
        }
        out.push(code & 0xff)
      } else if (next === 0x0d || next === 0x0a) {
        if (next === 0x0d && pdf[pos + 1] === 0x0a) pos++
      } else {
        out.push(ESCAPES[next] ?? next)
      }
      continue
    }
    if (byte === 0x28) depth++
    if (byte === 0x29 && --depth === 0) return Uint8Array.from(out)
    out.push(byte)
  }
  return undefined
}

// PDF 32000-1 §7.3.4.3 hexadecimal string, starting after "<".
function readHexString(pdf: Uint8Array, start: number): Uint8Array | undefined {
  const end = pdf.indexOf(0x3e, start)
  if (end === -1) return undefined
  let hex = ''
  for (const byte of pdf.subarray(start, end)) {
    if (PDF_WHITESPACE.has(byte)) continue
    const char = String.fromCharCode(byte)
    if (!/[0-9a-f]/i.test(char)) return undefined
    hex += char
  }
  if (hex.length % 2 === 1) hex += '0'
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))
}

// Text strings are PDFDocEncoding or UTF-16BE with a BOM. The URL is ASCII, so for the
// single-byte form we accept ASCII only.
function decodeTextString(bytes: Uint8Array | undefined): string | undefined {
  if (!bytes) return undefined
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    if (bytes.length % 2 !== 0) return undefined
    let text = ''
    for (let i = 2; i < bytes.length; i += 2)
      text += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!)
    return text
  }
  return bytes.every((byte) => byte < 0x80) ? String.fromCharCode(...bytes) : undefined
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

function unescapeXml(text: string): string | undefined {
  let valid = true
  const out = text.replace(/&([^;&]*)(;?)/g, (match, ref: string, semicolon: string) => {
    const char = semicolon ? decodeEntity(ref) : undefined
    if (char === undefined) valid = false
    return char ?? match
  })
  return valid ? out : undefined
}

function decodeEntity(ref: string): string | undefined {
  if (!ref.startsWith('#')) return XML_ENTITIES[ref]
  const code = /^#x[0-9a-f]+$/i.test(ref)
    ? parseInt(ref.slice(2), 16)
    : /^#[0-9]+$/.test(ref)
      ? parseInt(ref.slice(1), 10)
      : NaN
  return code > 0 && code < 0x80 ? String.fromCharCode(code) : undefined
}
