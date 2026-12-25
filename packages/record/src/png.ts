// Reads and writes the verify URL in a PNG `iTXt` chunk (keyword "certinova", uncompressed).
import { concatBytes, utf8DecodeStrict, utf8Encode } from './bytes.ts'
import { ErrorCode, RecordError, attempt, fail, ok, type Result } from './errors.ts'

export const PNG_KEYWORD = 'certinova'

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
const MAX_CHUNK_LENGTH = 0x7fffffff
const KEYWORD_BYTES = utf8Encode(PNG_KEYWORD)

interface Chunk {
  readonly type: string
  readonly start: number
  readonly end: number
  readonly data: Uint8Array
}

/** Returns a new PNG with the URL in an iTXt chunk before the first IDAT; replaces an old one. */
export function embedInPng(png: Uint8Array, url: string): Uint8Array {
  const chunks = readChunks(png)
  const firstIdat = chunks.findIndex((chunk) => chunk.type === 'IDAT')
  if (firstIdat === -1) throw new RecordError(ErrorCode.PngInvalid, 'PNG has no IDAT chunk')
  const parts: Uint8Array[] = [SIGNATURE]
  chunks.forEach((chunk, index) => {
    if (index === firstIdat) parts.push(buildChunk('iTXt', buildItxtData(url)))
    if (!isOurChunk(chunk)) parts.push(png.subarray(chunk.start, chunk.end))
  })
  return concatBytes(...parts)
}

export function extractFromPng(png: Uint8Array): Result<string> {
  const chunks = attempt(() => readChunks(png))
  if (!chunks.ok) return chunks
  const ours = chunks.value.filter(isOurChunk)
  if (ours.length === 0) return fail(ErrorCode.EmbedNotFound, 'no certinova iTXt chunk')
  if (ours.length > 1) return fail(ErrorCode.EmbedMultiple, 'more than one certinova iTXt chunk')
  return parseItxtText(ours[0]!.data)
}

function buildItxtData(text: string): Uint8Array {
  // keyword, NUL, compression flag 0, compression method 0, empty language, NUL,
  // empty translated keyword, NUL, UTF-8 text.
  return concatBytes(KEYWORD_BYTES, Uint8Array.of(0, 0, 0, 0, 0), utf8Encode(text))
}

function parseItxtText(data: Uint8Array): Result<string> {
  let pos = KEYWORD_BYTES.length + 1
  const [flag, method] = [data[pos], data[pos + 1]]
  if (flag !== 0 || method !== 0)
    return fail(ErrorCode.EmbedInvalid, 'iTXt text must be uncompressed')
  pos += 2
  for (let field = 0; field < 2; field++) {
    const nul = data.indexOf(0, pos)
    if (nul === -1) return fail(ErrorCode.EmbedInvalid, 'truncated iTXt chunk')
    pos = nul + 1
  }
  const text = utf8DecodeStrict(data.subarray(pos))
  return text === undefined ? fail(ErrorCode.EmbedInvalid, 'iTXt text is not UTF-8') : ok(text)
}

function isOurChunk(chunk: Chunk): boolean {
  if (chunk.type !== 'iTXt' || chunk.data[KEYWORD_BYTES.length] !== 0) return false
  return KEYWORD_BYTES.every((byte, i) => chunk.data[i] === byte)
}

function readChunks(png: Uint8Array): Chunk[] {
  if (png.length < SIGNATURE.length || !SIGNATURE.every((byte, i) => png[i] === byte)) {
    throw new RecordError(ErrorCode.PngInvalid, 'not a PNG file')
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  const chunks: Chunk[] = []
  let pos = SIGNATURE.length
  while (pos < png.length) {
    if (png.length - pos < 12) throw new RecordError(ErrorCode.PngInvalid, 'truncated chunk')
    const length = view.getUint32(pos)
    const typeBytes = png.subarray(pos + 4, pos + 8)
    if (length > MAX_CHUNK_LENGTH || length > png.length - pos - 12) {
      throw new RecordError(ErrorCode.PngInvalid, 'chunk length out of range')
    }
    if (!typeBytes.every((byte) => (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122))) {
      throw new RecordError(ErrorCode.PngInvalid, 'invalid chunk type')
    }
    const end = pos + 12 + length
    if (crc32(png.subarray(pos + 4, end - 4)) !== view.getUint32(end - 4)) {
      throw new RecordError(ErrorCode.PngCrcMismatch, 'chunk CRC does not match')
    }
    const type = String.fromCharCode(...typeBytes)
    chunks.push({ type, start: pos, end, data: png.subarray(pos + 8, end - 4) })
    pos = end
    if (type === 'IEND') break
  }
  if (chunks[0]?.type !== 'IHDR' || chunks.at(-1)?.type !== 'IEND') {
    throw new RecordError(ErrorCode.PngInvalid, 'PNG must start with IHDR and end with IEND')
  }
  return chunks
}

function buildChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(utf8Encode(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

let crcTable: Uint32Array | undefined

export function crc32(bytes: Uint8Array): number {
  crcTable ??= makeCrcTable()
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
}
