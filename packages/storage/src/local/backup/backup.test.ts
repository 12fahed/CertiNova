import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SCHEMA_VERSION } from '../../schema/migrations.ts'
import { seed, setup, type TestDatabase } from '../../testing/setup.ts'
import { BACKUP_TABLES } from './tables.ts'

let source: TestDatabase

beforeEach(async () => {
  source = await setup({ backup: { appVersion: '2.0.0' } })
})
afterEach(() => source.driver.close())

/** A workspace that touches every table. */
async function fill(db: TestDatabase) {
  const { workspace, project, design } = await seed(db)
  const folder = await db.data.folders.create({ workspaceId: workspace.id, name: 'Events' })
  const sub = await db.data.folders.create({
    workspaceId: workspace.id,
    name: '2026',
    parentId: folder.id,
  })
  await db.data.projects.update(project.id, { folderId: sub.id })
  await db.data.designVersions.save(design.id, { label: 'Draft' })
  const asset = await db.data.assets.create({
    workspaceId: workspace.id,
    kind: 'image',
    name: 'Logo',
    mime: 'image/png',
    bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]),
  })
  const key = await db.data.keys.create({
    workspaceId: workspace.id,
    label: 'Key',
    publicKey: new Uint8Array(32).fill(9),
  })
  const list = await db.data.recipients.createList({
    projectId: project.id,
    name: 'People',
    columns: ['name', 'photo'],
    rows: [
      { name: 'Ada', photo: 'ada.png' },
      { name: 'Grace', photo: 'grace.png' },
    ],
    fieldMap: { name: 'recipient', photo: null },
    source: { kind: 'csv', name: 'people.csv' },
  })
  const image = (fileName: string, bytes: Uint8Array) => ({
    fileName,
    mime: 'image/png',
    bytes,
    width: 4,
    height: 3,
  })
  // ada.png has the logo's bytes, so the backup holds two files, not three.
  await db.data.recipients.putPhotos(list.id, [
    image('Ada.png', new Uint8Array([137, 80, 78, 71, 1, 2, 3])),
    image('Grace.png', new Uint8Array([137, 80, 78, 71, 9])),
  ])
  const photos = await db.data.recipients.photos(list.id)
  const batch = await db.data.batches.create({
    projectId: project.id,
    kind: 'verifiable',
    designId: design.id,
    recipientListId: list.id,
    keyId: key.id,
    rows: [
      { values: { name: 'Ada' }, record: new Uint8Array([1]), signature: new Uint8Array([2]) },
    ],
    photoIds: photos.filter((photo) => photo.fileName === 'Ada.png').map((photo) => photo.id),
    options: { projectTitle: 'Hackathon', issueDate: 1_800_000_000_000, expiryDate: null },
  })
  await db.data.settings.set('recipients.retentionDays', 30, workspace.id)
  await db.data.settings.set('install.id', 'global-only')
  await db.data.outbox.enqueue('app_opened', {})
  await db.data.usage.dismissNotice()
  await db.data.usage.claimAppOpened('2026-01-01')
  return { workspace, asset, list, batch }
}

async function dump(db: TestDatabase, workspaceId: string) {
  const out: Record<string, unknown[]> = {}
  for (const table of BACKUP_TABLES) {
    out[table.name] = await db.driver.all(
      `SELECT * FROM ${table.name} WHERE ${table.where} ORDER BY rowid`,
      [workspaceId],
    )
  }
  return out
}

function rezip(archive: Uint8Array, change: (files: Record<string, Uint8Array>) => void) {
  const files = unzipSync(archive)
  change(files)
  return zipSync(files as Zippable)
}

function editJson(archive: Uint8Array, entry: string, edit: (value: never) => unknown) {
  return rezip(archive, (files) => {
    files[entry] = strToU8(JSON.stringify(edit(JSON.parse(strFromU8(files[entry]!)) as never)))
  })
}

/** Drops the batches' options column, which schema 3 added. */
function withoutBatchOptions(files: Record<string, Uint8Array>): void {
  const batches = JSON.parse(strFromU8(files['data/batches.json']!))
  files['data/batches.json'] = strToU8(
    JSON.stringify(batches.map(({ options: _, ...row }: Record<string, unknown>) => row)),
  )
}

/** Rewrites a current backup the way schema 1 wrote it. */
function toSchema1(archive: Uint8Array): Uint8Array {
  return rezip(archive, (files) => {
    withoutBatchOptions(files)
    const manifest = JSON.parse(strFromU8(files['manifest.json']!))
    const assets = JSON.parse(strFromU8(files['data/assets.json']!)) as { sha256: string }[]
    const keep = new Set(assets.map((asset) => `blobs/${asset.sha256}`))
    for (const name of Object.keys(files)) {
      if (name.startsWith('blobs/') && !keep.has(name)) delete files[name]
    }
    delete files['data/recipient_photos.json']
    delete files['data/batch_photos.json']
    delete manifest.counts.recipient_photos
    delete manifest.counts.batch_photos
    manifest.counts.blobs = keep.size
    manifest.schemaVersion = 1
    files['manifest.json'] = strToU8(JSON.stringify(manifest))
    const lists = JSON.parse(strFromU8(files['data/recipient_lists.json']!))
    files['data/recipient_lists.json'] = strToU8(
      JSON.stringify(
        lists.map(({ field_map: _, source: __, ...row }: Record<string, unknown>) => row),
      ),
    )
  })
}

describe('backup', () => {
  it('writes a readable manifest and no global data', async () => {
    const { workspace } = await fill(source)
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const files = unzipSync(archive)
    const manifest = JSON.parse(strFromU8(files['manifest.json']!))
    expect(manifest).toMatchObject({
      format: 'certinova-backup',
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      app: { name: 'CertiNova', version: '2.0.0' },
      workspace: { id: workspace.id, name: 'Main' },
      counts: {
        workspaces: 1,
        folders: 2,
        design_versions: 1,
        recipient_rows: 2,
        recipient_photos: 2,
        blobs: 2,
      },
    })
    const settings = JSON.parse(strFromU8(files['data/settings.json']!))
    expect(settings).toEqual([
      expect.objectContaining({ key: 'recipients.retentionDays', value: 30 }),
    ])
    expect(Object.keys(files).some((name) => /outbox|usage/.test(name))).toBe(false)
    const install = await source.data.usage.install()
    expect(strFromU8(archive, true)).not.toContain(install.installId)
    for (const entry of Object.values(files)) {
      expect(strFromU8(entry, true)).not.toContain(install.installId)
    }
    const designs = JSON.parse(strFromU8(files['data/designs.json']!))
    expect(designs[0].document).toEqual({ width: 800, layers: [] })
    const lists = JSON.parse(strFromU8(files['data/recipient_lists.json']!))
    expect(lists[0]).toMatchObject({
      field_map: { name: 'recipient', photo: null },
      source: { kind: 'csv', name: 'people.csv' },
    })
    const batches = JSON.parse(strFromU8(files['data/batches.json']!))
    expect(batches[0].options).toEqual({
      projectTitle: 'Hackathon',
      issueDate: 1_800_000_000_000,
      expiryDate: null,
    })
    expect(Object.keys(files).filter((name) => name.startsWith('blobs/'))).toHaveLength(2)
  })

  it('round-trips into another device with the same IDs', async () => {
    const { workspace, list } = await fill(source)
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const target = await setup()
    const result = await target.local.backup.importWorkspace(archive)
    expect(result).toMatchObject({ workspaceId: workspace.id, remapped: false })
    expect(await dump(target, workspace.id)).toEqual(await dump(source, workspace.id))
    expect(await target.data.settings.get('install.id')).toBeNull()
    expect(await target.data.outbox.count()).toBe(0)
    const photos = await target.data.recipients.photos(list.id)
    expect(photos).toEqual(await source.data.recipients.photos(list.id))
    expect(await target.data.recipients.photoBytes(photos[0]!.id)).toEqual(
      new Uint8Array([137, 80, 78, 71, 1, 2, 3]),
    )
    expect(await target.data.recipients.getList(list.id)).toEqual(
      await source.data.recipients.getList(list.id),
    )
    await target.driver.close()
  })

  it('never copies or overwrites the install ID and usage state', async () => {
    const { workspace } = await fill(source)
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const target = await setup()
    const before = await target.data.usage.install()
    await target.local.backup.importWorkspace(archive)
    expect(await target.data.usage.install()).toEqual(before)
    expect(before.installId).not.toBe((await source.data.usage.install()).installId)
    const forged = rezip(archive, (files) => {
      files['data/usage_install.json'] = strToU8(JSON.stringify([{ install_id: 'cloned' }]))
    })
    await expect(target.local.backup.importWorkspace(forged)).rejects.toMatchObject({
      code: 'backup-invalid',
    })
    expect(await target.data.usage.install()).toEqual(before)
    await target.driver.close()
  })

  it('keeps batch photos whose list photo was deleted before the backup', async () => {
    const { workspace, list, batch } = await fill(source)
    const [ada] = await source.data.recipients.photos(list.id)
    await source.data.recipients.deletePhotos([ada!.id])
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    expect(JSON.parse(strFromU8(unzipSync(archive)['data/batch_photos.json']!))).toHaveLength(1)
    const target = await setup()
    await target.local.backup.importWorkspace(archive)
    const [kept] = await target.data.batches.photos(batch.id)
    expect(kept).toMatchObject({ fileName: 'Ada.png', width: 4, height: 3 })
    expect(await target.data.batches.photoBytes(batch.id, kept!.fileKey)).toEqual(
      new Uint8Array([137, 80, 78, 71, 1, 2, 3]),
    )
    await target.driver.close()
  })

  it('imports a backup from schema 2, before batch photos and options', async () => {
    const { workspace, batch } = await fill(source)
    const old = rezip(await source.local.backup.exportWorkspace(workspace.id), (files) => {
      withoutBatchOptions(files)
      const manifest = JSON.parse(strFromU8(files['manifest.json']!))
      delete files['data/batch_photos.json']
      delete manifest.counts.batch_photos
      manifest.schemaVersion = 2
      files['manifest.json'] = strToU8(JSON.stringify(manifest))
    })
    const target = await setup()
    const result = await target.local.backup.importWorkspace(old)
    expect(result.counts).toMatchObject({ batch_photos: 0, recipient_photos: 2 })
    expect(await target.data.batches.photos(batch.id)).toEqual([])
    expect((await target.data.batches.get(batch.id))?.options).toBeNull()
    await target.driver.close()
  })

  it('imports a backup from schema 1, before field maps, sources and photos', async () => {
    const { workspace, list } = await fill(source)
    const old = toSchema1(await source.local.backup.exportWorkspace(workspace.id))
    const target = await setup()
    const result = await target.local.backup.importWorkspace(old)
    expect(result.counts).toMatchObject({ recipient_lists: 1, recipient_photos: 0, blobs: 1 })
    expect(await target.data.recipients.getList(list.id)).toMatchObject({
      columns: ['name', 'photo'],
      rowCount: 2,
      fieldMap: {},
      source: null,
      photoCount: 0,
    })
    expect(await target.data.assets.list(workspace.id)).toHaveLength(1)
    await target.driver.close()
  })

  it('imports a second copy with fresh IDs and all references remapped', async () => {
    const { workspace, asset } = await fill(source)
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const result = await source.local.backup.importWorkspace(
      new Blob([archive as Uint8Array<ArrayBuffer>]),
    )
    expect(result.remapped).toBe(true)
    expect(result.workspaceId).not.toBe(workspace.id)

    const before = await dump(source, workspace.id)
    const after = await dump(source, result.workspaceId)
    const ids = new Map<string, string>()
    for (const table of BACKUP_TABLES) {
      const a = before[table.name] as Record<string, unknown>[]
      const b = after[table.name] as Record<string, unknown>[]
      expect(b.length, table.name).toBe(a.length)
      a.forEach((row, i) => {
        for (const column of table.columns) {
          const x = row[column.name]
          const y = b[i]![column.name]
          if ((column.type === 'id' || column.type === 'ref') && typeof x === 'string') {
            expect(y).not.toBe(x)
            if (ids.has(x)) expect(ids.get(x)).toBe(y)
            ids.set(x, y as string)
          } else if (table.name === 'workspaces' && column.name === 'name') {
            expect(y).toBe(`${x as string} (imported)`)
          } else {
            expect(y, `${table.name}.${column.name}`).toEqual(x)
          }
        }
      })
    }
    expect(await source.driver.all('PRAGMA foreign_key_check')).toEqual([])
    const blobs = await source.driver.get<{ n: number }>('SELECT count(*) AS n FROM asset_blobs')
    expect(blobs?.n).toBe(2)
    const copies = await source.data.assets.list(result.workspaceId)
    expect(copies[0]!.sha256).toBe(asset.sha256)
  })

  it('keeps fonts up to the desktop limit, over the web upload limit', async () => {
    const workspace = await source.data.workspaces.create({ name: 'Desktop' })
    const bytes = new Uint8Array(40_000_000).fill(7)
    const font = await source.data.assets.create({
      workspaceId: workspace.id,
      kind: 'font',
      name: 'Noto Sans CJK',
      mime: 'font/otf',
      bytes,
    })
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const target = await setup()
    await target.local.backup.importWorkspace(archive)
    expect((await target.data.assets.bytes(font.id)).byteLength).toBe(40_000_000)
    await target.driver.close()
  })

  it('round-trips an empty workspace', async () => {
    const workspace = await source.data.workspaces.create({ name: 'Empty' })
    const archive = await source.local.backup.exportWorkspace(workspace.id)
    const target = await setup()
    await target.local.backup.importWorkspace(archive)
    expect(await target.data.workspaces.list()).toEqual([workspace])
    await target.driver.close()
  })

  describe('rejects', () => {
    let archive: Uint8Array
    let workspaceId: string

    beforeEach(async () => {
      workspaceId = (await fill(source)).workspace.id
      archive = await source.local.backup.exportWorkspace(workspaceId)
    })

    const cases: [string, () => Uint8Array, string][] = [
      ['bytes that are not a ZIP', () => new Uint8Array([1, 2, 3, 4]), 'backup-invalid'],
      [
        'a missing manifest',
        () => rezip(archive, (files) => delete files['manifest.json']),
        'backup-invalid',
      ],
      [
        'another format',
        () => editJson(archive, 'manifest.json', (m: object) => ({ ...m, format: 'zip' })),
        'backup-invalid',
      ],
      [
        'a newer format version',
        () => editJson(archive, 'manifest.json', (m: object) => ({ ...m, formatVersion: 2 })),
        'backup-unsupported',
      ],
      [
        'a newer schema',
        () =>
          editJson(archive, 'manifest.json', (m: object) => ({
            ...m,
            schemaVersion: SCHEMA_VERSION + 1,
          })),
        'backup-unsupported',
      ],
      [
        'an unexpected file',
        () => rezip(archive, (files) => (files['evil.sh'] = strToU8('rm -rf /'))),
        'backup-invalid',
      ],
      [
        'an unknown table',
        () => rezip(archive, (files) => (files['data/secrets.json'] = strToU8('[]'))),
        'backup-invalid',
      ],
      [
        'a count that does not match',
        () => editJson(archive, 'data/folders.json', (rows: unknown[]) => rows.slice(1)),
        'backup-invalid',
      ],
      [
        'a damaged asset file',
        () =>
          rezip(archive, (files) => {
            const name = Object.keys(files).find((n) => n.startsWith('blobs/'))!
            files[name] = new Uint8Array(files[name]!.length)
          }),
        'backup-invalid',
      ],
      [
        'a reference outside the backup',
        () =>
          editJson(archive, 'data/projects.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, folder_id: '0190a000-0000-7000-8000-000000000000' })),
          ),
        'backup-invalid',
      ],
      [
        'an unknown column',
        () =>
          editJson(archive, 'data/designs.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, extra: 1 })),
          ),
        'backup-invalid',
      ],
      [
        'a value of the wrong type',
        () =>
          editJson(archive, 'data/recipient_rows.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, values: { name: 42 } })),
          ),
        'backup-invalid',
      ],
      [
        'a value the schema refuses',
        () =>
          editJson(archive, 'data/batches.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, kind: 'gold' })),
          ),
        'backup-invalid',
      ],
      [
        'a malformed field map',
        () =>
          editJson(archive, 'data/recipient_lists.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, field_map: { name: 42 } })),
          ),
        'backup-invalid',
      ],
      [
        'a malformed source',
        () =>
          editJson(archive, 'data/recipient_lists.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, source: { kind: 'pdf' } })),
          ),
        'backup-invalid',
      ],
      [
        'a photo without its file',
        () =>
          rezip(archive, (files) => {
            const photos = JSON.parse(strFromU8(files['data/recipient_photos.json']!))
            delete files[`blobs/${photos[1].sha256}`]
          }),
        'backup-invalid',
      ],
      [
        'a photo with the wrong size',
        () =>
          editJson(archive, 'data/recipient_photos.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, size: 1 })),
          ),
        'backup-invalid',
      ],
      [
        'a photo that is not an image',
        () =>
          editJson(archive, 'data/recipient_photos.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, mime: 'text/html' })),
          ),
        'backup-invalid',
      ],
      [
        'two photos with one key in a list',
        () =>
          editJson(archive, 'data/recipient_photos.json', (rows: Record<string, unknown>[]) =>
            rows.map((r) => ({ ...r, file_key: 'same.png' })),
          ),
        'backup-invalid',
      ],
      [
        'a photo count missing from the manifest',
        () =>
          editJson(archive, 'manifest.json', (m: { counts: Record<string, number> }) => {
            delete m.counts['recipient_photos']
            return m
          }),
        'backup-invalid',
      ],
      [
        'a schema 1 backup with photos',
        () =>
          rezip(toSchema1(archive), (files) => {
            files['data/recipient_photos.json'] = strToU8('[]')
          }),
        'backup-invalid',
      ],
      [
        'a schema 1 backup with a field map',
        () =>
          editJson(toSchema1(archive), 'data/recipient_lists.json', (rows: object[]) =>
            rows.map((r) => ({ ...r, field_map: {} })),
          ),
        'backup-invalid',
      ],
      [
        'a second workspace',
        () =>
          editJson(archive, 'data/workspaces.json', (rows: Record<string, unknown>[]) => [
            ...rows,
            { ...rows[0], id: '0190a000-0000-7000-8000-000000000001' },
          ]),
        'backup-invalid',
      ],
    ]

    it.each(cases)('%s', async (_, make, code) => {
      const target = await setup()
      await expect(target.local.backup.importWorkspace(make())).rejects.toMatchObject({ code })
      expect(await target.data.workspaces.list()).toEqual([])
      await target.driver.close()
    })

    it('a file over the size limits, before inflating it', async () => {
      const bomb = zipSync({
        'manifest.json': strToU8('{}'),
        ['blobs/'.padEnd(70, 'a')]: new Uint8Array(5 * 1024 * 1024),
      })
      expect(bomb.byteLength).toBeLessThan(64 * 1024)
      const target = await setup({ backup: { limits: { maxBlobBytes: 1024 * 1024 } } })
      await expect(target.local.backup.importWorkspace(bomb)).rejects.toMatchObject({
        code: 'backup-too-large',
      })
      const small = await setup({ backup: { limits: { maxArchiveBytes: 100 } } })
      await expect(small.local.backup.importWorkspace(archive)).rejects.toMatchObject({
        code: 'backup-too-large',
      })
      const total = await setup({ backup: { limits: { maxTotalBytes: 1000 } } })
      await expect(total.local.backup.importWorkspace(archive)).rejects.toMatchObject({
        code: 'backup-too-large',
      })
      await Promise.all([target, small, total].map((db) => db.driver.close()))
    })
  })
})
