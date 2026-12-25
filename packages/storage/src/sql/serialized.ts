import type { SqlDriver, SqlExecutor, SqlParams, SqlRow, SqlRunResult } from './driver.ts'

/** A synchronous SQLite connection, such as node:sqlite or the WASM oo1 API. */
export interface SyncConnection {
  all(sql: string, params: SqlParams): SqlRow[]
  run(sql: string, params: SqlParams): SqlRunResult
  runMany(sql: string, paramsList: readonly SqlParams[]): number
  exec(sql: string): void
  close(): void
}

/**
 * Wraps a synchronous connection in the async driver API.
 * All work runs one at a time, so an open transaction never sees statements from other callers.
 */
export function createSerializedDriver(conn: SyncConnection): SqlDriver {
  let queue: Promise<unknown> = Promise.resolve()
  let closed = false

  function serialize<T>(fn: () => T | Promise<T>): Promise<T> {
    const result = queue.then(() => {
      if (closed) throw new Error('Database is closed')
      return fn()
    })
    queue = result.catch(() => undefined)
    return result
  }

  function executor(guard: () => void, depth: number): SqlExecutor {
    let savepoint = 0
    return {
      all: async <T extends object>(sql: string, params: SqlParams = []) => {
        guard()
        return conn.all(sql, params) as T[]
      },
      get: async <T extends object>(sql: string, params: SqlParams = []) => {
        guard()
        return conn.all(sql, params)[0] as T | undefined
      },
      run: async (sql, params = []) => {
        guard()
        return conn.run(sql, params)
      },
      runMany: async (sql, paramsList) => {
        guard()
        return conn.runMany(sql, paramsList)
      },
      exec: async (sql) => {
        guard()
        conn.exec(sql)
      },
      transaction: async (fn) => {
        guard()
        const name = `sp_${depth}_${savepoint++}`
        conn.exec(`SAVEPOINT ${name}`)
        let active = true
        try {
          const value = await fn(executor(() => (guard(), assertActive(active)), depth + 1))
          conn.exec(`RELEASE ${name}`)
          return value
        } catch (error) {
          conn.exec(`ROLLBACK TO ${name}; RELEASE ${name}`)
          throw error
        } finally {
          active = false
        }
      },
    }
  }

  const direct = executor(() => undefined, 0)

  return {
    all: (sql, params) => serialize(() => direct.all(sql, params)),
    get: (sql, params) => serialize(() => direct.get(sql, params)),
    run: (sql, params) => serialize(() => direct.run(sql, params)),
    runMany: (sql, paramsList) => serialize(() => direct.runMany(sql, paramsList)),
    exec: (sql) => serialize(() => direct.exec(sql)),
    transaction: (fn) =>
      serialize(async () => {
        conn.exec('BEGIN IMMEDIATE')
        let active = true
        try {
          const value = await fn(executor(() => assertActive(active), 1))
          conn.exec('COMMIT')
          return value
        } catch (error) {
          conn.exec('ROLLBACK')
          throw error
        } finally {
          active = false
        }
      }),
    close: () =>
      serialize(() => {
        closed = true
        conn.close()
      }),
  }
}

function assertActive(active: boolean): void {
  if (!active) throw new Error('Transaction has already finished')
}
