export type SqlValue = string | number | bigint | Uint8Array | null
export type SqlParams = readonly SqlValue[]
export type SqlRow = Record<string, SqlValue>

export interface SqlRunResult {
  changes: number
}

/** Runs SQL. Both the driver and an open transaction implement it. */
export interface SqlExecutor {
  all<T extends object = SqlRow>(sql: string, params?: SqlParams): Promise<T[]>
  get<T extends object = SqlRow>(sql: string, params?: SqlParams): Promise<T | undefined>
  run(sql: string, params?: SqlParams): Promise<SqlRunResult>
  /** Runs one prepared statement for each parameter list. Returns the total changes. */
  runMany(sql: string, paramsList: readonly SqlParams[]): Promise<number>
  /** Runs one or more statements without parameters. */
  exec(sql: string): Promise<void>
  /**
   * Runs `fn` atomically. Inside `fn` use only the given executor.
   * Nested calls use savepoints.
   */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>
}

export interface SqlDriver extends SqlExecutor {
  close(): Promise<void>
}
