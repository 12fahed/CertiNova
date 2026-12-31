// A D1 database as SQL text that `wrangler d1 execute --file` restores into an empty database.
// D1 has no export binding inside Workers, so this reads table by table with keyset pages.

export interface DumpOptions {
  /** Rows per query. */
  readonly pageSize?: number
  /** A multi-row INSERT is cut when its text passes this many characters. */
  readonly statementChars?: number
}

export interface DumpStats {
  tables: number
  rows: number
  queries: number
}

interface SchemaRow {
  type: 'table' | 'index' | 'trigger' | 'view'
  name: string
  sql: string
}

interface ColumnRow {
  name: string
  pk: number
}

const EXCLUDED = (name: string) => name.startsWith('sqlite_') || name.startsWith('_cf_')

export const quoteIdent = (name: string): string => `"${name.replace(/"/g, '""')}"`

/**
 * SQLite's quote() keeps a newline inside a string literal. Splitting it out with char() keeps
 * each INSERT on one line, which line-based tools (and `D1Database.exec`) need.
 */
export function oneLine(values: string): string {
  return values.replace(/\r/g, "'||char(13)||'").replace(/\n/g, "'||char(10)||'")
}

export function emptyStats(): DumpStats {
  return { tables: 0, rows: 0, queries: 0 }
}

export async function* dumpDatabase(
  db: D1Database,
  options: DumpOptions = {},
  stats: DumpStats = emptyStats(),
): AsyncGenerator<string> {
  const pageSize = options.pageSize ?? 500
  const statementChars = options.statementChars ?? 30_000
  const { results: schema } = await db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND type IN ('table', 'index', 'trigger', 'view')
       ORDER BY rowid`,
    )
    .all<SchemaRow>()
  stats.queries++
  const objects = schema.filter((row) => !EXCLUDED(row.name))
  const tables = objects.filter((row) => row.type === 'table')

  yield '-- CertiNova D1 backup. Restore into an empty database:\n'
  yield '--   wrangler d1 execute <database> --remote --file <this file>\n'
  yield 'PRAGMA defer_foreign_keys = on;\n'
  for (const table of tables) yield `${table.sql};\n`
  for (const table of tables) {
    stats.tables++
    yield* dumpTable(db, table, pageSize, statementChars, stats)
  }
  // Indexes and triggers after the data: faster to load, and triggers must not fire on it.
  for (const row of objects) if (row.type !== 'table') yield `${row.sql};\n`
}

async function* dumpTable(
  db: D1Database,
  table: SchemaRow,
  pageSize: number,
  statementChars: number,
  stats: DumpStats,
): AsyncGenerator<string> {
  const name = quoteIdent(table.name)
  const { results: columns } = await db.prepare(`PRAGMA table_info(${name})`).all<ColumnRow>()
  stats.queries++
  if (columns.length === 0) return
  const withoutRowid = /\bWITHOUT\s+ROWID\b/i.test(table.sql)
  const keys = withoutRowid
    ? columns
        .filter((column) => column.pk > 0)
        .sort((a, b) => a.pk - b.pk)
        .map((column) => quoteIdent(column.name))
    : ['rowid']
  const keyAliases = keys.map((_, i) => `k${i}`)
  const values = columns.map((column) => `quote(${quoteIdent(column.name)})`).join(" || ',' || ")
  const select = `SELECT ${keys.map((key, i) => `${key} AS ${keyAliases[i]}`).join(', ')}, ${values} AS v FROM ${name}`
  const order = `ORDER BY ${keys.join(', ')} LIMIT ?`
  const after = `WHERE (${keys.join(', ')}) > (${keys.map(() => '?').join(', ')})`
  const prefix = `INSERT INTO ${name} (${columns.map((column) => quoteIdent(column.name)).join(', ')}) VALUES `

  let last: unknown[] | null = null
  for (;;) {
    const statement: D1PreparedStatement =
      last === null
        ? db.prepare(`${select} ${order}`).bind(pageSize)
        : db.prepare(`${select} ${after} ${order}`).bind(...last, pageSize)
    const { results } = await statement.all<Record<string, unknown>>()
    stats.queries++
    if (results.length === 0) return
    let pending = ''
    for (const row of results) {
      const tuple = `(${oneLine(String(row['v']))})`
      if (pending !== '' && pending.length + tuple.length > statementChars) {
        yield `${prefix}${pending};\n`
        pending = ''
      }
      pending = pending === '' ? tuple : `${pending},${tuple}`
    }
    if (pending !== '') yield `${prefix}${pending};\n`
    stats.rows += results.length
    if (results.length < pageSize) return
    const tail = results[results.length - 1]!
    last = keyAliases.map((alias) => tail[alias])
  }
}
