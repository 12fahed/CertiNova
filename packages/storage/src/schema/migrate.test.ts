import { describe, expect, it } from 'vitest'
import { openNodeDriver } from '../node/driver.ts'
import { openDeviceDatabase } from '../open.ts'
import { migrate, userVersion } from './migrate.ts'
import { MIGRATIONS, SCHEMA_VERSION, type Migration } from './migrations.ts'

const TABLES = [
  'asset_blobs',
  'assets',
  'batch_photos',
  'batch_rows',
  'batches',
  'design_versions',
  'designs',
  'folders',
  'keys',
  'outbox',
  'projects',
  'recipient_lists',
  'recipient_photos',
  'recipient_rows',
  'settings',
  'usage_install',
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

  it('keeps recipient lists when it adds field maps, sources and photos (1 → 2)', async () => {
    const db = openNodeDriver()
    await migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 1),
    )
    const ws = '0190a000-0000-7000-8000-000000000001'
    const project = '0190a000-0000-7000-8000-000000000002'
    const list = '0190a000-0000-7000-8000-000000000003'
    await db.exec(`
      INSERT INTO workspaces VALUES ('${ws}', 'W', 1, 1);
      INSERT INTO projects VALUES ('${project}', '${ws}', NULL, 'P', 1, 1);
      INSERT INTO recipient_lists VALUES ('${list}', '${project}', 'L', '["name"]', 1, 2, NULL);
      INSERT INTO recipient_rows VALUES ('0190a000-0000-7000-8000-000000000004', '${list}', 0, '{"name":"Ada"}');
    `)
    expect(await migrate(db)).toEqual({ from: 1, to: SCHEMA_VERSION })
    const { data } = await openDeviceDatabase(db)
    expect(await data.recipients.getList(list)).toEqual({
      id: list,
      projectId: project,
      name: 'L',
      columns: ['name'],
      fieldMap: {},
      source: null,
      rowCount: 1,
      photoCount: 0,
      createdAt: 1,
      updatedAt: 2,
      purgedAt: null,
    })
    expect((await data.recipients.rows(list))[0]?.values).toEqual({ name: 'Ada' })
    expect(await data.recipients.photos(list)).toEqual([])
    expect((await db.all('PRAGMA foreign_key_check')).length).toBe(0)
    await db.close()
  })

  it('keeps batches when it adds batch photos and options (2 → 3)', async () => {
    const db = openNodeDriver()
    await migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 2),
    )
    const ws = '0190a000-0000-7000-8000-000000000001'
    const project = '0190a000-0000-7000-8000-000000000002'
    const batch = '0190a000-0000-7000-8000-000000000003'
    await db.exec(`
      INSERT INTO workspaces VALUES ('${ws}', 'W', 1, 1);
      INSERT INTO projects VALUES ('${project}', '${ws}', NULL, 'P', 1, 1);
      INSERT INTO batches (id, project_id, kind, status, row_count, created_at, updated_at)
        VALUES ('${batch}', '${project}', 'plain', 'issued', 0, 1, 1);
    `)
    expect(await migrate(db)).toEqual({ from: 2, to: SCHEMA_VERSION })
    const { data } = await openDeviceDatabase(db)
    expect(await data.batches.get(batch)).toMatchObject({ status: 'issued', options: null })
    expect(await data.batches.photos(batch)).toEqual([])
    expect((await db.all('PRAGMA foreign_key_check')).length).toBe(0)
    await db.close()
  })

  it('keeps queued events when it adds the usage install (3 → 4)', async () => {
    const db = openNodeDriver()
    await migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 3),
    )
    await db.exec(`
      INSERT INTO outbox (id, kind, payload, created_at, next_attempt_at)
        VALUES ('0190a000-0000-7000-8000-000000000001', 'app_opened', '{}', 1, 1);
    `)
    expect(await migrate(db)).toEqual({ from: 3, to: 4 })
    const { data } = await openDeviceDatabase(db)
    expect(await data.outbox.count()).toBe(1)
    expect((await data.usage.install()).noticeShownAt).toBeNull()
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
