import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { StorageError } from '../errors.ts'
import { openDeviceDatabase } from '../open.ts'
import type { SqlValue } from '../sql/driver.ts'
import { openTauriDriver, type TauriInvoke } from './driver.ts'
import vectors from './wire-vectors.json' with { type: 'json' }
import { decodeChanges, decodeRows, encodeRequest, Op, Tag } from './wire.ts'

type Described = Record<string, string | number | null>

function valueOf(described: Described): SqlValue {
  const [kind, raw] = Object.entries(described)[0]!
  switch (kind) {
    case 'int': {
      const n = BigInt(raw as string)
      return Number.isSafeInteger(Number(n)) ? Number(n) : n
    }
    case 'float':
      return raw as number
    case 'text':
      return raw as string
    case 'blob':
      return fromHex(raw as string)
  }
  return null
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')
const fromHex = (text: string) => new Uint8Array(Buffer.from(text, 'hex'))

/** Reads a request back, as src-tauri/src/sql/wire.rs does. Test only. */
function decodeRequest(bytes: Uint8Array): { op: number; sql: string; lists: SqlValue[][] } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0
  const u32 = () => ((at += 4), view.getUint32(at - 4, true))
  const slice = () => {
    const length = u32()
    at += length
    return bytes.subarray(at - length, at)
  }
  const value = (): SqlValue => {
    const tag = bytes[at++]
    if (tag === Tag.int) return ((at += 8), view.getBigInt64(at - 8, true))
    if (tag === Tag.float) return ((at += 8), view.getFloat64(at - 8, true))
    if (tag === Tag.text) return new TextDecoder().decode(slice())
    if (tag === Tag.blob) return slice().slice()
    return null
  }
  const list = () => Array.from({ length: u32() }, value)
  const op = bytes[at++]!
  const sql = new TextDecoder().decode(slice())
  const lists =
    op === Op.runMany ? Array.from({ length: u32() }, list) : op === Op.exec ? [] : [list()]
  return { op, sql, lists }
}

/** Encodes an answer, as the Rust side does. Test only. */
function encodeAnswer(columns: string[], rows: SqlValue[][]): Uint8Array {
  const chunks: Uint8Array[] = []
  const u32 = (n: number) => {
    const b = new Uint8Array(4)
    new DataView(b.buffer).setUint32(0, n, true)
    chunks.push(b)
  }
  const bytes = (b: Uint8Array) => (u32(b.length), chunks.push(b))
  u32(columns.length)
  for (const column of columns) bytes(new TextEncoder().encode(column))
  u32(rows.length)
  for (const row of rows) {
    for (const value of row) {
      if (value === null) chunks.push(Uint8Array.of(Tag.null))
      else if (typeof value === 'bigint' || Number.isInteger(value)) {
        const b = new Uint8Array(9)
        b[0] = Tag.int
        new DataView(b.buffer).setBigInt64(1, BigInt(value as number), true)
        chunks.push(b)
      } else if (typeof value === 'number') {
        const b = new Uint8Array(9)
        b[0] = Tag.float
        new DataView(b.buffer).setFloat64(1, value, true)
        chunks.push(b)
      } else if (typeof value === 'string') {
        chunks.push(Uint8Array.of(Tag.text))
        bytes(new TextEncoder().encode(value))
      } else {
        chunks.push(Uint8Array.of(Tag.blob))
        bytes(value)
      }
    }
  }
  return Uint8Array.from(chunks.flatMap((chunk) => [...chunk]))
}

function changes(n: number): ArrayBuffer {
  const b = new ArrayBuffer(8)
  new DataView(b).setBigInt64(0, BigInt(n), true)
  return b
}

interface Fake {
  invoke: TauriInvoke
  db: DatabaseSync
  calls: string[]
  maxInFlight: number
}

/** The Rust commands over node:sqlite, answering a tick later like real IPC. */
function fakeBackend(): Fake {
  const db = new DatabaseSync(':memory:', { readBigInts: true })
  let inFlight = 0
  const fake: Fake = {
    db,
    calls: [],
    maxInFlight: 0,
    async invoke(command, args) {
      inFlight++
      fake.maxInFlight = Math.max(fake.maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 0))
      inFlight--
      fake.calls.push(command)
      if (command !== 'sql') return null
      const { op, sql, lists } = decodeRequest(args as Uint8Array)
      try {
        if (op === Op.exec) {
          db.exec(sql)
          return new ArrayBuffer(0)
        }
        const statement = db.prepare(sql)
        const input = (list: SqlValue[]) => list as SQLInputValue[]
        if (op === Op.all) {
          const rows = statement.all(...input(lists[0]!)) as Record<string, SqlValue>[]
          const columns = statement.columns().map((c) => c.name)
          return encodeAnswer(
            columns,
            rows.map((row) => columns.map((c) => row[c]!)),
          ).buffer
        }
        let total = 0
        for (const list of lists) total += Number(statement.run(...input(list)).changes)
        return changes(total)
      } catch (error) {
        throw { code: 'sql', message: (error as Error).message }
      }
    },
  }
  return fake
}

describe('wire format', () => {
  it('encodes requests like the Rust side reads them', () => {
    for (const vector of vectors.requests) {
      const params =
        vector.op === Op.runMany
          ? (vector.params as Described[][]).map((list) => list.map(valueOf))
          : (vector.params as Described[]).map(valueOf)
      expect(hex(encodeRequest(vector.op as Op, vector.sql, params)), vector.name).toBe(vector.hex)
    }
  })

  it('decodes answers the Rust side writes', () => {
    const [rows, count] = vectors.answers
    const decoded = decodeRows(fromHex(rows!.hex))
    expect(decoded).toEqual(
      rows!.rows!.map((row) =>
        Object.fromEntries(rows!.columns!.map((column, i) => [column, valueOf(row[i]!)])),
      ),
    )
    expect(decodeChanges(fromHex(count!.hex))).toBe(3)
  })

  it('keeps big integers exact and refuses values SQLite cannot store', () => {
    const big = 2n ** 62n
    const answer = encodeAnswer(['n', 'm'], [[big, -(2 ** 53) + 1]])
    expect(decodeRows(answer)).toEqual([{ n: big, m: -(2 ** 53) + 1 }])
    expect(() => encodeRequest(Op.run, 'x', [2n ** 64n])).toThrow(StorageError)
    expect(() => encodeRequest(Op.run, 'x', [{} as unknown as SqlValue])).toThrow(StorageError)
  })

  it('copies blobs out of the answer, so they can be transferred', () => {
    const answer = encodeAnswer(['a', 'b'], [[new Uint8Array(3).fill(1), new Uint8Array(2)]])
    const [row] = decodeRows(answer)
    const a = row!['a'] as Uint8Array
    expect(a.byteOffset).toBe(0)
    expect(a.buffer.byteLength).toBe(3)
  })
})

describe('tauri driver', () => {
  it('runs statements and returns values of every type', async () => {
    const fake = fakeBackend()
    const db = await openTauriDriver(fake.invoke)
    await db.exec('CREATE TABLE t (i INTEGER, r REAL, s TEXT, b BLOB)')
    const blob = new Uint8Array(1 << 20).fill(7)
    expect(await db.run('INSERT INTO t VALUES (?, ?, ?, ?)', [1, 0.25, 'ünï', blob])).toEqual({
      changes: 1,
    })
    expect(await db.runMany('INSERT INTO t (i) VALUES (?)', [[2], [3]])).toBe(2)
    expect(await db.runMany('INSERT INTO t (i) VALUES (?)', [])).toBe(0)
    const row = await db.get<{ i: number; r: number; s: string; b: Uint8Array }>(
      'SELECT * FROM t WHERE i = ?',
      [1],
    )
    expect(row).toEqual({ i: 1, r: 0.25, s: 'ünï', b: blob })
    expect(await db.all('SELECT i FROM t WHERE b IS NULL ORDER BY i')).toEqual([{ i: 2 }, { i: 3 }])
    await db.close()
    expect(fake.calls.at(0)).toBe('sql_open')
    expect(fake.calls.at(-1)).toBe('sql_close')
  })

  it('keeps one call in flight and transactions apart from other callers', async () => {
    const fake = fakeBackend()
    const db = await openTauriDriver(fake.invoke)
    await db.exec('CREATE TABLE t (v INTEGER NOT NULL)')
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const transaction = db.transaction(async (tx) => {
      await Promise.all([tx.run('INSERT INTO t VALUES (1)'), tx.run('INSERT INTO t VALUES (2)')])
      await tx
        .transaction(async (inner) => {
          await inner.run('INSERT INTO t VALUES (3)')
          throw new Error('inner')
        })
        .catch(() => undefined)
      await gate
      throw new Error('undo')
    })
    const outside = db.run('INSERT INTO t VALUES (4)')
    release()
    await expect(transaction).rejects.toThrow('undo')
    await outside
    expect(await db.all('SELECT v FROM t')).toEqual([{ v: 4 }])
    expect(fake.maxInFlight).toBe(1)
  })

  it('maps SQLite errors to StorageError and keeps going', async () => {
    const fake = fakeBackend()
    const db = await openTauriDriver(fake.invoke)
    await db.exec('CREATE TABLE t (v INTEGER PRIMARY KEY)')
    await db.run('INSERT INTO t VALUES (1)')
    const failed = db.run('INSERT INTO t VALUES (1)')
    await expect(failed).rejects.toBeInstanceOf(StorageError)
    await expect(failed).rejects.toMatchObject({ code: 'internal', message: /UNIQUE/ })
    expect(await db.get('SELECT count(*) AS n FROM t')).toEqual({ n: 1 })
  })

  it('reports a closed database with the closed code', async () => {
    const invoke: TauriInvoke = async (command) => {
      if (command === 'sql_open') return null
      throw { code: 'closed', message: 'Database is closed' }
    }
    const db = await openTauriDriver(invoke)
    await expect(db.all('SELECT 1')).rejects.toMatchObject({ code: 'closed' })
  })

  it('opens the device database: migrations, repositories and retention', async () => {
    const fake = fakeBackend()
    const device = await openDeviceDatabase(await openTauriDriver(fake.invoke))
    expect(device.migration.from).toBe(0)
    const workspace = await device.data.workspaces.create({ name: 'Desk' })
    const project = await device.data.projects.create({ workspaceId: workspace.id, name: 'P' })
    expect((await device.data.projects.get(project.id))?.name).toBe('P')
  })
})
