// Minimal deterministic CBOR (RFC 8949 §4.2.1) for the subset the record uses:
// unsigned integers, byte strings, text strings and maps with text keys.
import { compareBytes, concatBytes, utf8DecodeStrict, utf8Encode } from './bytes.ts'
import { ErrorCode, RecordError } from './errors.ts'

export type CborValue = number | string | Uint8Array | CborMap
export type CborMap = ReadonlyMap<string, CborValue>

export const Major = {
  Uint: 0,
  NegInt: 1,
  Bytes: 2,
  Text: 3,
  Array: 4,
  Map: 5,
  Tag: 6,
  Simple: 7,
} as const
export type Major = (typeof Major)[keyof typeof Major]

const MAJOR_NAMES = ['uint', 'negative int', 'bytes', 'text', 'array', 'map', 'tag', 'simple/float']
const LONE_SURROGATE = /\p{Cs}/u
const TWO_POW_32 = 2 ** 32
export const DEFAULT_MAX_DEPTH = 4

export function encodeCbor(value: CborValue): Uint8Array {
  const chunks: Uint8Array[] = []
  writeItem(value, chunks)
  return concatBytes(...chunks)
}

function writeItem(value: CborValue, out: Uint8Array[]): void {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new RecordError(ErrorCode.CborIntOutOfRange, `cannot encode ${value} as uint`)
    }
    out.push(head(Major.Uint, value))
  } else if (typeof value === 'string') {
    const bytes = encodeText(value)
    out.push(head(Major.Text, bytes.length), bytes)
  } else if (value instanceof Uint8Array) {
    out.push(head(Major.Bytes, value.length), value.slice())
  } else if (value instanceof Map) {
    const entries = [...value].map(([key, item]) => {
      const keyBytes = encodeText(key)
      return { key: concatBytes(head(Major.Text, keyBytes.length), keyBytes), item }
    })
    entries.sort((a, b) => compareBytes(a.key, b.key))
    out.push(head(Major.Map, entries.length))
    for (const { key, item } of entries) {
      out.push(key)
      writeItem(item, out)
    }
  } else {
    throw new RecordError(ErrorCode.CborUnsupportedType, 'unsupported value type')
  }
}

function encodeText(text: string): Uint8Array {
  if (LONE_SURROGATE.test(text)) {
    throw new RecordError(ErrorCode.CborInvalidUtf8, 'text contains a lone surrogate')
  }
  return utf8Encode(text)
}

// Shortest-form head: major type in the top 3 bits, argument in the low 5 bits plus 0–8 bytes.
export function head(major: Major, n: number): Uint8Array {
  const type = major << 5
  if (n < 24) return Uint8Array.of(type | n)
  if (n <= 0xff) return Uint8Array.of(type | 24, n)
  if (n <= 0xffff) return Uint8Array.of(type | 25, n >> 8, n & 0xff)
  const out = new Uint8Array(n <= 0xffffffff ? 5 : 9)
  const view = new DataView(out.buffer)
  if (out.length === 5) {
    out[0] = type | 26
    view.setUint32(1, n)
  } else {
    out[0] = type | 27
    view.setUint32(1, Math.floor(n / TWO_POW_32))
    view.setUint32(5, n >>> 0)
  }
  return out
}

export interface DecodeOptions {
  readonly maxDepth?: number
}

// Strict decoder: accepts only the canonical encoding of the supported subset, so that
// decode(encode(x)) and encode(decode(bytes)) are both identities.
export function decodeCbor(bytes: Uint8Array, options: DecodeOptions = {}): CborValue {
  const reader = new Reader(bytes, options.maxDepth ?? DEFAULT_MAX_DEPTH)
  const value = reader.item(0)
  if (reader.pos !== bytes.length) {
    throw new RecordError(
      ErrorCode.CborTrailingBytes,
      `${bytes.length - reader.pos} trailing bytes`,
    )
  }
  return value
}

class Reader {
  pos = 0
  private readonly bytes: Uint8Array
  private readonly view: DataView
  private readonly maxDepth: number

  constructor(bytes: Uint8Array, maxDepth: number) {
    this.bytes = bytes
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.maxDepth = maxDepth
  }

  item(depth: number): CborValue {
    const { major, argument } = this.head()
    switch (major) {
      case Major.Uint:
        return argument
      case Major.Bytes:
        return this.take(argument).slice()
      case Major.Text:
        return this.text(argument)
      case Major.Map:
        return this.map(argument, depth)
      default:
        throw new RecordError(ErrorCode.CborUnsupportedType, `unsupported ${MAJOR_NAMES[major]}`)
    }
  }

  private head(): { major: Major; argument: number } {
    const initial = this.take(1)[0]!
    const major = (initial >> 5) as Major
    const info = initial & 0x1f
    if (
      major === Major.NegInt ||
      major === Major.Array ||
      major === Major.Tag ||
      major === Major.Simple
    ) {
      throw new RecordError(ErrorCode.CborUnsupportedType, `unsupported ${MAJOR_NAMES[major]}`)
    }
    if (info < 24) return { major, argument: info }
    if (info === 24) return { major, argument: this.minimal(this.take(1)[0]!, 24) }
    if (info === 25) return { major, argument: this.minimal(this.uint(2), 0x100) }
    if (info === 26) return { major, argument: this.minimal(this.uint(4), 0x10000) }
    if (info === 27) {
      const high = this.uint(4)
      const low = this.uint(4)
      if (high === 0) throw nonCanonical()
      const value = high * TWO_POW_32 + low
      if (!Number.isSafeInteger(value)) {
        throw new RecordError(ErrorCode.CborIntOutOfRange, 'integer above 2^53 - 1')
      }
      return { major, argument: value }
    }
    if (info === 31) {
      throw new RecordError(ErrorCode.CborIndefiniteLength, 'indefinite length is not allowed')
    }
    throw new RecordError(ErrorCode.CborMalformed, `reserved additional info ${info}`)
  }

  private minimal(value: number, floor: number): number {
    if (value < floor) throw nonCanonical()
    return value
  }

  private uint(size: 2 | 4): number {
    const start = this.pos
    this.take(size)
    return size === 2 ? this.view.getUint16(start) : this.view.getUint32(start)
  }

  private text(length: number): string {
    const text = utf8DecodeStrict(this.take(length))
    if (text === undefined) throw new RecordError(ErrorCode.CborInvalidUtf8, 'invalid UTF-8')
    return text
  }

  private map(length: number, depth: number): CborMap {
    if (depth >= this.maxDepth) throw new RecordError(ErrorCode.CborMalformed, 'nesting too deep')
    // Each entry needs at least two bytes; reject absurd lengths before looping.
    if (length * 2 > this.bytes.length - this.pos) throw truncated()
    const map = new Map<string, CborValue>()
    let previousKey: Uint8Array | undefined
    for (let i = 0; i < length; i++) {
      const keyStart = this.pos
      if (keyStart < this.bytes.length && this.bytes[keyStart]! >> 5 !== Major.Text) {
        throw new RecordError(ErrorCode.CborUnsupportedType, 'map keys must be text')
      }
      const key = this.item(depth + 1) as string
      const keyBytes = this.bytes.subarray(keyStart, this.pos)
      if (previousKey) {
        const order = compareBytes(previousKey, keyBytes)
        if (order === 0) throw new RecordError(ErrorCode.CborDuplicateKey, `duplicate key "${key}"`)
        if (order > 0)
          throw new RecordError(ErrorCode.CborUnsortedKeys, `key "${key}" out of order`)
      }
      previousKey = keyBytes
      map.set(key, this.item(depth + 1))
    }
    return map
  }

  private take(length: number): Uint8Array {
    if (length > this.bytes.length - this.pos) throw truncated()
    const start = this.pos
    this.pos += length
    return this.bytes.subarray(start, this.pos)
  }
}

function nonCanonical(): RecordError {
  return new RecordError(ErrorCode.CborNonCanonical, 'integer or length not in shortest form')
}

function truncated(): RecordError {
  return new RecordError(ErrorCode.CborTruncated, 'unexpected end of input')
}
