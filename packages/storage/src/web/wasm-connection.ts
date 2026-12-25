import type { BindingSpec, Database } from '@sqlite.org/sqlite-wasm'
import type { SqlParams, SqlRow } from '../sql/driver.ts'
import type { SyncConnection } from '../sql/serialized.ts'

export function wasmConnection(db: Database): SyncConnection {
  const bind = (params: SqlParams) => (params.length ? { bind: params as BindingSpec } : {})
  return {
    all: (sql, params) =>
      db.exec(sql, { ...bind(params), rowMode: 'object', returnValue: 'resultRows' }) as SqlRow[],
    run: (sql, params) => {
      db.exec(sql, bind(params))
      return { changes: Number(db.changes()) }
    },
    runMany: (sql, paramsList) => {
      if (!paramsList.length) return 0
      const statement = db.prepare(sql)
      let changes = 0
      try {
        for (const params of paramsList) {
          statement.bind(params as BindingSpec).stepReset()
          changes += Number(db.changes())
        }
      } finally {
        statement.finalize()
      }
      return changes
    },
    exec: (sql) => {
      db.exec(sql)
    },
    close: () => db.close(),
  }
}
