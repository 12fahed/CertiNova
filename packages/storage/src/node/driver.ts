import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import type { SqlDriver, SqlParams, SqlRow } from '../sql/driver.ts'
import { createSerializedDriver, type SyncConnection } from '../sql/serialized.ts'

/** Opens a database with Node's built-in SQLite. Use `':memory:'` for tests. */
export function openNodeDriver(path = ':memory:'): SqlDriver {
  const db = new DatabaseSync(path)
  const statements = new Map<string, StatementSync>()

  function prepare(sql: string): StatementSync {
    let statement = statements.get(sql)
    if (!statement) {
      statement = db.prepare(sql)
      statements.set(sql, statement)
    }
    return statement
  }

  const conn: SyncConnection = {
    all: (sql, params) => prepare(sql).all(...toInput(params)) as SqlRow[],
    run: (sql, params) => ({ changes: Number(prepare(sql).run(...toInput(params)).changes) }),
    runMany: (sql, paramsList) => {
      const statement = prepare(sql)
      let changes = 0
      for (const params of paramsList) changes += Number(statement.run(...toInput(params)).changes)
      return changes
    },
    exec: (sql) => db.exec(sql),
    close: () => {
      statements.clear()
      db.close()
    },
  }
  return createSerializedDriver(conn)
}

function toInput(params: SqlParams): SQLInputValue[] {
  return params as SQLInputValue[]
}
