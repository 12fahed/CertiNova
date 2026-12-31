import { StorageError } from '../errors.ts'
import type { SqlParams, SqlRow, SqlValue } from '../sql/driver.ts'

/**
 * The binary format of the desktop app's `sql` command (src-tauri/src/sql/wire.rs). Little
 * endian. Blobs travel as raw bytes, never as JSON arrays.
 *
 * Request: op u8, sql (u32 length + UTF-8), then for `all` and `run` one parameter list, for
 * `runMany` a u32 count of lists. A list is a u32 count of values.
 * Value: tag u8 (0 null, 1 i64, 2 f64, 3 text, 4 blob), then the i64 or f64, or a u32 length and
 * the bytes.
 * Answer: `all` gives u32 column count, the names, u32 row count and the values row by row;
 * `run` and `runMany` give the changes as i64; `exec` gives nothing.
 */
export const Op = { all: 1, run: 2, runMany: 3, exec: 4 } as const
export type Op = (typeof Op)[keyof typeof Op]

export const Tag = { null: 0, int: 1, float: 2, text: 3, blob: 4 } as const

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const I64_MIN = -(2n ** 63n)
const I64_MAX = 2n ** 63n - 1n
const TWO_32 = 2 ** 32

type Part =
  | { tag: 0 }
  | { tag: 1; value: bigint | number }
  | { tag: 2; value: number }
  | { tag: 3 | 4; bytes: Uint8Array }

function part(value: unknown): Part {
  if (value === null || value === undefined) return { tag: Tag.null }
  switch (typeof value) {
    case 'number':
      return Number.isSafeInteger(value) ? { tag: Tag.int, value } : { tag: Tag.float, value }
    case 'bigint':
      if (value < I64_MIN || value > I64_MAX) throw new StorageError('invalid', 'Integer too large')
      return { tag: Tag.int, value }
    case 'boolean':
      return { tag: Tag.int, value: value ? 1 : 0 }
    case 'string':
      return { tag: Tag.text, bytes: encoder.encode(value) }
  }
  if (value instanceof Uint8Array) return { tag: Tag.blob, bytes: value }
  if (value instanceof ArrayBuffer) return { tag: Tag.blob, bytes: new Uint8Array(value) }
  throw new StorageError('invalid', `Cannot store a value of type ${typeof value}`)
}

const partSize = (p: Part) =>
  p.tag === 0 ? 1 : p.tag === 1 || p.tag === 2 ? 9 : 5 + p.bytes.length

/** Encodes one call. Sizes everything first, so a large blob is copied once. */
export function encodeRequest(
  op: Op,
  sql: string,
  params: SqlParams | readonly SqlParams[] = [],
): Uint8Array<ArrayBuffer> {
  const text = encoder.encode(sql)
  const lists: Part[][] =
    op === Op.runMany
      ? (params as readonly SqlParams[]).map((list) => list.map(part))
      : op === Op.exec
        ? []
        : [(params as SqlParams).map(part)]
  let size = 1 + 4 + text.length + (op === Op.runMany ? 4 : 0)
  for (const list of lists) size += 4 + list.reduce((sum, p) => sum + partSize(p), 0)

  const out = new Uint8Array(size)
  const view = new DataView(out.buffer)
  let at = 0
  const u32 = (n: number) => {
    view.setUint32(at, n, true)
    at += 4
  }
  const bytes = (b: Uint8Array) => {
    u32(b.length)
    out.set(b, at)
    at += b.length
  }
  out[at++] = op
  bytes(text)
  if (op === Op.runMany) u32(lists.length)
  for (const list of lists) {
    u32(list.length)
    for (const p of list) {
      out[at++] = p.tag
      if (p.tag === Tag.int) {
        view.setBigInt64(at, BigInt(p.value), true)
        at += 8
      } else if (p.tag === Tag.float) {
        view.setFloat64(at, p.value, true)
        at += 8
      } else if (p.tag === Tag.text || p.tag === Tag.blob) bytes(p.bytes)
    }
  }
  return out
}

class Reader {
  at = 0
  readonly view: DataView
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }
  u8(): number {
    return this.view.getUint8(this.at++)
  }
  u32(): number {
    const n = this.view.getUint32(this.at, true)
    this.at += 4
    return n
  }
  /** A number when it is safe, else a bigint, like the WASM driver. */
  i64(): number | bigint {
    const low = this.view.getUint32(this.at, true)
    const high = this.view.getInt32(this.at + 4, true)
    this.at += 8
    if (high >= -0x200000 && high < 0x200000) return high * TWO_32 + low
    return this.view.getBigInt64(this.at - 8, true)
  }
  f64(): number {
    const n = this.view.getFloat64(this.at, true)
    this.at += 8
    return n
  }
  slice(): Uint8Array {
    const length = this.u32()
    if (this.at + length > this.bytes.length) throw new RangeError('Truncated answer')
    const start = this.at
    this.at += length
    return this.bytes.subarray(start, start + length)
  }
  text(): string {
    return decoder.decode(this.slice())
  }
  value(): SqlValue {
    const tag = this.u8()
    switch (tag) {
      case Tag.null:
        return null
      case Tag.int:
        return this.i64()
      case Tag.float:
        return this.f64()
      case Tag.text:
        return this.text()
      case Tag.blob:
        // A copy with its own buffer: callers may transfer it to a worker.
        return this.slice().slice()
    }
    throw new RangeError(`Unknown value tag ${tag}`)
  }
}

export function decodeRows(answer: Uint8Array): SqlRow[] {
  const reader = new Reader(answer)
  const columns = Array.from({ length: reader.u32() }, () => reader.text())
  const count = reader.u32()
  const rows: SqlRow[] = new Array(count)
  for (let r = 0; r < count; r++) {
    const row: SqlRow = {}
    for (const column of columns) row[column] = reader.value()
    rows[r] = row
  }
  return rows
}

export function decodeChanges(answer: Uint8Array): number {
  return Number(new Reader(answer).i64())
}
