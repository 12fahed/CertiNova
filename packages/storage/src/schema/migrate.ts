import { StorageError } from '../errors.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import { MIGRATIONS, type Migration } from './migrations.ts'

export interface MigrateResult {
  from: number
  to: number
}

/** Turns on foreign keys and runs every pending migration, each in its own transaction. */
export async function migrate(
  db: SqlExecutor,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<MigrateResult> {
  // Must run outside a transaction to take effect.
  await db.exec('PRAGMA foreign_keys = ON')
  const from = await userVersion(db)
  const latest = migrations.at(-1)?.version ?? 0
  if (from > latest) {
    throw new StorageError(
      'schema-too-new',
      `Database schema ${from} is newer than this app supports (${latest})`,
    )
  }
  for (const migration of migrations) {
    if (migration.version <= from) continue
    await db.transaction(async (tx) => {
      if (typeof migration.up === 'string') await tx.exec(migration.up)
      else await migration.up(tx)
      await tx.exec(`PRAGMA user_version = ${migration.version}`)
    })
  }
  return { from, to: Math.max(from, latest) }
}

export async function userVersion(db: SqlExecutor): Promise<number> {
  const row = await db.get<{ user_version: number }>('PRAGMA user_version')
  return Number(row?.user_version ?? 0)
}
