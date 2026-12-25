import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openNodeDriver } from '../node/driver.ts'
import type { SqlDriver } from './driver.ts'

let db: SqlDriver

beforeEach(async () => {
  db = openNodeDriver()
  await db.exec('CREATE TABLE t (v INTEGER NOT NULL)')
})
afterEach(() => db.close())

const count = async () => (await db.get<{ n: number }>('SELECT count(*) AS n FROM t'))?.n

describe('serialized driver', () => {
  it('commits a transaction', async () => {
    await db.transaction(async (tx) => {
      await tx.run('INSERT INTO t VALUES (?)', [1])
      await tx.runMany('INSERT INTO t VALUES (?)', [[2], [3]])
    })
    expect(await count()).toBe(3)
  })

  it('rolls back a failed transaction', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.run('INSERT INTO t VALUES (1)')
        throw new Error('stop')
      }),
    ).rejects.toThrow('stop')
    expect(await count()).toBe(0)
  })

  it('rolls back only the failed savepoint', async () => {
    await db.transaction(async (tx) => {
      await tx.run('INSERT INTO t VALUES (1)')
      await tx
        .transaction(async (inner) => {
          await inner.run('INSERT INTO t VALUES (2)')
          throw new Error('inner')
        })
        .catch(() => undefined)
      await tx.transaction((inner) => inner.run('INSERT INTO t VALUES (3)'))
    })
    expect(await db.all('SELECT v FROM t ORDER BY v')).toEqual([{ v: 1 }, { v: 3 }])
  })

  it('keeps other callers out of an open transaction', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const transaction = db.transaction(async (tx) => {
      await tx.run('INSERT INTO t VALUES (1)')
      await gate
      throw new Error('undo')
    })
    const outside = db.run('INSERT INTO t VALUES (2)')
    release()
    await expect(transaction).rejects.toThrow('undo')
    await outside
    expect(await db.all('SELECT v FROM t')).toEqual([{ v: 2 }])
  })

  it('refuses a transaction executor after the transaction ends', async () => {
    let leaked: Parameters<Parameters<SqlDriver['transaction']>[0]>[0] | undefined
    await db.transaction(async (tx) => {
      leaked = tx
    })
    await expect(leaked!.run('INSERT INTO t VALUES (1)')).rejects.toThrow('already finished')
  })

  it('round-trips blobs and nulls', async () => {
    await db.exec('CREATE TABLE b (data BLOB)')
    await db.runMany('INSERT INTO b VALUES (?)', [[new Uint8Array([1, 2, 3])], [null]])
    const rows = await db.all<{ data: Uint8Array | null }>('SELECT data FROM b ORDER BY rowid')
    expect(rows.map((row) => row.data && [...row.data])).toEqual([[1, 2, 3], null])
  })

  it('rejects calls after close', async () => {
    const other = openNodeDriver()
    await other.close()
    await expect(other.exec('SELECT 1')).rejects.toThrow('closed')
  })
})
