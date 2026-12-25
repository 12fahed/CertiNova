import { describe, expect, it } from 'vitest'
import { openNodeDriver } from '../node/driver.ts'
import { migrate, userVersion } from './migrate.ts'
import { MIGRATIONS, SCHEMA_VERSION, type Migration } from './migrations.ts'

const TABLES = [
  'asset_blobs',
  'assets',
  'batch_rows',
  'batches',
  'design_versions',
  'designs',
  'folders',
  'keys',
  'outbox',
  'projects',
  'recipient_lists',
  'recipient_rows',
  'settings',
  'workspaces',
]

describe('migrate', () => {
  it('versions are 1, 2, 3 and so on', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1))
  })

  it.each(MIGRATIONS.map((m) => [m.version, m.name] as const))(
    'runs every migration up to %i (%s) from an empty database',
    async (version) => {
      const db = openNodeDriver()
      const result = await migrate(
        db,
        MIGRATIONS.filter((m) => m.version <= version),
      )
      expect(result).toEqual({ from: 0, to: version })
      expect(await userVersion(db)).toBe(version)
      expect((await db.all('PRAGMA foreign_key_check')).length).toBe(0)
      await db.close()
    },
  )

  it('creates the device schema with foreign keys on', async () => {
    const db = openNodeDriver()
    await migrate(db)
    const tables = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
    )
    expect(tables.map((t) => t.name)).toEqual(TABLES)
    expect(await db.get('PRAGMA foreign_keys')).toEqual({ foreign_keys: 1 })
    expect(await db.all('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }])
    await db.close()
  })

  it('does nothing the second time', async () => {
    const db = openNodeDriver()
    await migrate(db)
    expect(await migrate(db)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION })
    await db.close()
  })

  it('rolls back a failed migration and keeps the version', async () => {
    const db = openNodeDriver()
    const broken: Migration[] = [
      ...MIGRATIONS,
      {
        version: SCHEMA_VERSION + 1,
        name: 'broken',
        up: 'CREATE TABLE extra (x); SELECT * FROM nope',
      },
    ]
    await expect(migrate(db, broken)).rejects.toThrow()
    expect(await userVersion(db)).toBe(SCHEMA_VERSION)
    expect(await db.get("SELECT name FROM sqlite_schema WHERE name = 'extra'")).toBeUndefined()
    await db.close()
  })

  it('refuses a database from a newer app', async () => {
    const db = openNodeDriver()
    await db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`)
    await expect(migrate(db)).rejects.toMatchObject({ code: 'schema-too-new' })
    await db.close()
  })
})
