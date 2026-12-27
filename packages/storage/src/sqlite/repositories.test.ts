import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DATA_SOURCE_METHODS } from '../data-source.ts'
import { isUuid } from '../ids.ts'
import { DAY, START, seed, setup, type TestDatabase } from '../testing/setup.ts'
import { MAX_DESIGN_VERSIONS } from './design-versions.ts'

let db: TestDatabase

beforeEach(async () => {
  db = await setup()
})
afterEach(() => db.driver.close())

describe('DataSource', () => {
  it('lists exactly the methods each repository has', () => {
    for (const [name, methods] of Object.entries(DATA_SOURCE_METHODS)) {
      const repository = db.data[name as keyof typeof DATA_SOURCE_METHODS]
      const own = Object.getOwnPropertyNames(Object.getPrototypeOf(repository)).filter(
        (key) => key !== 'constructor',
      )
      expect(own.sort(), name).toEqual([...methods].sort())
    }
  })
})

describe('workspaces', () => {
  it('creates, renames, lists and deletes', async () => {
    const created = await db.data.workspaces.create({ name: '  Personal  ' })
    expect(isUuid(created.id)).toBe(true)
    expect(created.name).toBe('Personal')
    db.clock.advance(1000)
    const renamed = await db.data.workspaces.rename(created.id, 'Mine')
    expect(renamed).toMatchObject({ name: 'Mine', updatedAt: created.createdAt + 1000 })
    expect(await db.data.workspaces.list()).toEqual([renamed])
    await db.data.workspaces.delete(created.id)
    expect(await db.data.workspaces.get(created.id)).toBeNull()
  })

  it('rejects empty names and unknown IDs', async () => {
    await expect(db.data.workspaces.create({ name: '  ' })).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(db.data.workspaces.rename('nope', 'x')).rejects.toMatchObject({
      code: 'not-found',
    })
  })
})

describe('folders', () => {
  it('nests folders and blocks cycles', async () => {
    const { workspace } = await seed(db)
    const a = await db.data.folders.create({ workspaceId: workspace.id, name: 'A' })
    const b = await db.data.folders.create({ workspaceId: workspace.id, name: 'B', parentId: a.id })
    const c = await db.data.folders.create({ workspaceId: workspace.id, name: 'C', parentId: b.id })
    await expect(db.data.folders.update(a.id, { parentId: c.id })).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(db.data.folders.update(a.id, { parentId: a.id })).rejects.toMatchObject({
      code: 'invalid',
    })
    const moved = await db.data.folders.update(c.id, { parentId: null, name: 'C2' })
    expect(moved).toMatchObject({ parentId: null, name: 'C2' })
    expect((await db.data.folders.list(workspace.id)).map((f) => f.name)).toEqual(['A', 'B', 'C2'])
  })

  it('keeps folders inside one workspace', async () => {
    const one = await db.data.workspaces.create({ name: 'One' })
    const two = await db.data.workspaces.create({ name: 'Two' })
    const folder = await db.data.folders.create({ workspaceId: one.id, name: 'F' })
    await expect(
      db.data.folders.create({ workspaceId: two.id, name: 'G', parentId: folder.id }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      db.data.projects.create({ workspaceId: two.id, name: 'P', folderId: folder.id }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  it('deleting a folder deletes its subfolders and their projects', async () => {
    const { workspace } = await seed(db)
    const a = await db.data.folders.create({ workspaceId: workspace.id, name: 'A' })
    const b = await db.data.folders.create({ workspaceId: workspace.id, name: 'B', parentId: a.id })
    const inner = await db.data.projects.create({
      workspaceId: workspace.id,
      name: 'Inner',
      folderId: b.id,
    })
    await db.data.folders.delete(a.id)
    expect(await db.data.folders.list(workspace.id)).toEqual([])
    expect(await db.data.projects.get(inner.id)).toBeNull()
    expect(await db.data.projects.list(workspace.id)).toHaveLength(1)
  })
})

describe('projects', () => {
  it('filters by folder and moves between folders', async () => {
    const { workspace, project } = await seed(db)
    const folder = await db.data.folders.create({ workspaceId: workspace.id, name: 'F' })
    const inFolder = await db.data.projects.create({
      workspaceId: workspace.id,
      name: 'Nested',
      folderId: folder.id,
    })
    expect(
      (await db.data.projects.list(workspace.id, { folderId: null })).map((p) => p.id),
    ).toEqual([project.id])
    expect(
      (await db.data.projects.list(workspace.id, { folderId: folder.id })).map((p) => p.id),
    ).toEqual([inFolder.id])
    expect(await db.data.projects.list(workspace.id)).toHaveLength(2)
    const moved = await db.data.projects.update(inFolder.id, { folderId: null })
    expect(moved.folderId).toBeNull()
  })
})

describe('designs and versions', () => {
  it('stores the document as JSON', async () => {
    const { design } = await seed(db)
    const updated = await db.data.designs.update(design.id, { document: { a: [1, 'two', null] } })
    expect(updated.document).toEqual({ a: [1, 'two', null] })
    expect(updated.name).toBe('Certificate')
  })

  it('saves labelled versions and restores them', async () => {
    const { design } = await seed(db)
    const v1 = await db.data.designVersions.save(design.id, { label: 'First' })
    expect(v1).toMatchObject({ number: 1, reason: 'manual', label: 'First', pinned: false })
    await db.data.designs.update(design.id, { document: { changed: true } })
    const restored = await db.data.designVersions.restore(v1.id)
    expect(restored.document).toEqual({ width: 800, layers: [] })
    const list = await db.data.designVersions.list(design.id)
    expect(list.map((v) => [v.number, v.reason])).toEqual([
      [2, 'restore'],
      [1, 'manual'],
    ])
    expect((await db.data.designVersions.get(list[0]!.id))?.document).toEqual({ changed: true })
  })

  it(`keeps the last ${MAX_DESIGN_VERSIONS} versions and those a batch uses`, async () => {
    const { project, design } = await seed(db)
    const batch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
    })
    for (let i = 0; i < MAX_DESIGN_VERSIONS + 5; i++) await db.data.designVersions.save(design.id)
    const list = await db.data.designVersions.list(design.id)
    expect(list).toHaveLength(MAX_DESIGN_VERSIONS + 1)
    expect(list[0]!.number).toBe(MAX_DESIGN_VERSIONS + 6)
    const pinned = list.at(-1)!
    expect(pinned).toMatchObject({ id: batch.designVersionId, number: 1, pinned: true })
    await expect(db.data.designVersions.delete(pinned.id)).rejects.toMatchObject({
      code: 'conflict',
    })
    await db.data.designVersions.delete(list[0]!.id)
    expect(await db.data.designVersions.list(design.id)).toHaveLength(MAX_DESIGN_VERSIONS)
  })

  it('renames a version', async () => {
    const { design } = await seed(db)
    const v = await db.data.designVersions.save(design.id)
    expect((await db.data.designVersions.rename(v.id, 'Final')).label).toBe('Final')
    expect((await db.data.designVersions.rename(v.id, null)).label).toBeNull()
  })
})

describe('assets', () => {
  const bytes = new TextEncoder().encode('font data')

  it('stores the same bytes once and removes unused bytes', async () => {
    const one = await db.data.workspaces.create({ name: 'One' })
    const two = await db.data.workspaces.create({ name: 'Two' })
    const a = await db.data.assets.create({
      workspaceId: one.id,
      kind: 'font',
      name: 'Inter',
      mime: 'font/woff2',
      bytes,
    })
    const b = await db.data.assets.create({
      workspaceId: two.id,
      kind: 'font',
      name: 'Inter copy',
      mime: 'font/woff2',
      bytes,
    })
    expect(a.sha256).toBe(b.sha256)
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/)
    const blobs = async () =>
      (await db.driver.get<{ n: number }>('SELECT count(*) AS n FROM asset_blobs'))?.n
    expect(await blobs()).toBe(1)
    expect(new TextDecoder().decode(await db.data.assets.bytes(b.id))).toBe('font data')

    await db.data.assets.delete(a.id)
    expect(await blobs()).toBe(1)
    await db.data.workspaces.delete(two.id)
    expect(await blobs()).toBe(0)
  })

  it('filters by kind and validates input', async () => {
    const { workspace } = await seed(db)
    await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes,
    })
    expect(await db.data.assets.list(workspace.id, { kind: 'font' })).toEqual([])
    expect(await db.data.assets.list(workspace.id, { kind: 'image' })).toHaveLength(1)
    await expect(
      db.data.assets.create({
        workspaceId: workspace.id,
        kind: 'video' as 'image',
        name: 'x',
        mime: 'video/mp4',
        bytes,
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      db.data.assets.create({
        workspaceId: workspace.id,
        kind: 'image',
        name: 'x',
        mime: 'not a mime',
        bytes,
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })
})

describe('recipients', () => {
  it('imports 20,000 rows in one call and pages through them', async () => {
    const { project } = await seed(db)
    const rows = Array.from({ length: 20_000 }, (_, i) => ({
      name: `Person ${i}`,
      email: `${i}@x.org`,
    }))
    const started = performance.now()
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Attendees',
      columns: ['name', 'email'],
      rows,
    })
    expect(performance.now() - started).toBeLessThan(5000)
    expect(list.rowCount).toBe(20_000)
    const page = await db.data.recipients.rows(list.id, { offset: 19_998, limit: 10 })
    expect(page.map((row) => [row.position, row.values['name']])).toEqual([
      [19_998, 'Person 19998'],
      [19_999, 'Person 19999'],
    ])
  })

  it('appends, replaces, updates and deletes rows', async () => {
    const { project } = await seed(db)
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['name'],
      rows: [{ name: 'A' }],
    })
    db.clock.advance(DAY)
    const appended = await db.data.recipients.appendRows(list.id, [{ name: 'B' }, { name: 'C' }])
    expect(appended.rowCount).toBe(3)
    expect(appended.updatedAt).toBe(list.updatedAt + DAY)
    const rows = await db.data.recipients.rows(list.id)
    expect(rows.map((r) => [r.position, r.values['name']])).toEqual([
      [0, 'A'],
      [1, 'B'],
      [2, 'C'],
    ])
    const updated = await db.data.recipients.updateRow(rows[1]!.id, { name: 'Bee' })
    expect(updated.values).toEqual({ name: 'Bee' })
    await db.data.recipients.deleteRows([rows[0]!.id, rows[2]!.id])
    expect((await db.data.recipients.rows(list.id)).map((r) => r.values['name'])).toEqual(['Bee'])
    const replaced = await db.data.recipients.replaceRows(list.id, [{ name: 'X' }])
    expect(replaced.rowCount).toBe(1)
  })

  it('validates columns and values', async () => {
    const { project } = await seed(db)
    await expect(
      db.data.recipients.createList({ projectId: project.id, name: 'L', columns: ['a', 'a'] }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      db.data.recipients.createList({
        projectId: project.id,
        name: 'L',
        columns: ['a'],
        rows: [{ a: 1 as unknown as string }],
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    expect(await db.data.recipients.lists(project.id)).toEqual([])
  })
})

describe('batches', () => {
  it('snapshots the design before issuing and stores rows', async () => {
    const { workspace, project, design } = await seed(db)
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['name'],
    })
    const key = await db.data.keys.create({
      workspaceId: workspace.id,
      label: 'Main key',
      publicKey: new Uint8Array(32).fill(7),
    })
    const batch = await db.data.batches.create({
      projectId: project.id,
      kind: 'verifiable',
      status: 'issuing',
      designId: design.id,
      recipientListId: list.id,
      keyId: key.id,
      rows: [
        { values: { name: 'A' }, record: new Uint8Array([1, 2]), signature: new Uint8Array([3]) },
      ],
    })
    expect(batch).toMatchObject({ rowCount: 1, status: 'issuing', keyId: key.id })
    const version = await db.data.designVersions.get(batch.designVersionId!)
    expect(version).toMatchObject({ reason: 'issue', pinned: true, document: design.document })

    const more = await db.data.batches.addRows(batch.id, [{ values: { name: 'B' } }])
    expect(more.rowCount).toBe(2)
    expect((await db.data.batches.setStatus(batch.id, 'issued')).status).toBe('issued')
    const rows = await db.data.batches.rows(batch.id)
    expect(rows.map((r) => [r.position, r.values['name'], r.record && [...r.record]])).toEqual([
      [0, 'A', [1, 2]],
      [1, 'B', null],
    ])
  })

  it('keeps references inside the project and workspace', async () => {
    const first = await seed(db, 'One')
    const second = await seed(db, 'Two')
    await expect(
      db.data.batches.create({
        projectId: first.project.id,
        kind: 'plain',
        designId: second.design.id,
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      db.data.batches.create({ projectId: first.project.id, kind: 'bad' as 'plain' }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  it('stores options as opaque JSON', async () => {
    const { project } = await seed(db)
    const options = { title: 'Hackathon', issued: 1_800_000_000_000, end: null, tags: ['a'] }
    const batch = await db.data.batches.create({ projectId: project.id, kind: 'plain', options })
    expect(batch.options).toEqual(options)
    expect((await db.data.batches.get(batch.id))?.options).toEqual(options)
    const bare = await db.data.batches.create({ projectId: project.id, kind: 'plain' })
    expect(bare.options).toBeNull()
    await expect(
      db.data.batches.create({ projectId: project.id, kind: 'plain', options: 'x'.repeat(70_000) }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  it('shares one version between batches from an unchanged design', async () => {
    const { project, design } = await seed(db)
    const create = () =>
      db.data.batches.create({ projectId: project.id, kind: 'plain', designId: design.id })
    const first = await create()
    const second = await create()
    expect(second.designVersionId).toBe(first.designVersionId)
    expect(await db.data.designVersions.list(design.id)).toHaveLength(1)
  })

  it('snapshots again when the design changed between batches', async () => {
    const { project, design } = await seed(db)
    const create = () =>
      db.data.batches.create({ projectId: project.id, kind: 'plain', designId: design.id })
    const first = await create()
    await db.data.designs.update(design.id, { document: { width: 900, layers: [] } })
    const second = await create()
    expect(second.designVersionId).not.toBe(first.designVersionId)
    const list = await db.data.designVersions.list(design.id)
    expect(list.map((v) => [v.number, v.reason])).toEqual([
      [2, 'issue'],
      [1, 'issue'],
    ])
    expect((await db.data.designVersions.get(second.designVersionId!))?.document).toEqual({
      width: 900,
      layers: [],
    })
  })

  it('reuses a version saved by hand when it holds the current document', async () => {
    const { project, design } = await seed(db)
    const saved = await db.data.designVersions.save(design.id, { label: 'Final' })
    const batch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
    })
    expect(batch.designVersionId).toBe(saved.id)
    expect(await db.data.designVersions.list(design.id)).toMatchObject([
      { id: saved.id, reason: 'manual', label: 'Final', pinned: true },
    ])
  })

  it('snapshots when only an older version matches the document', async () => {
    const { project, design } = await seed(db)
    const old = await db.data.designVersions.save(design.id)
    await db.data.designs.update(design.id, { document: { changed: true } })
    await db.data.designVersions.save(design.id)
    await db.data.designs.update(design.id, { document: design.document })
    const batch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
    })
    expect(batch.designVersionId).not.toBe(old.id)
    expect(await db.data.designVersions.get(batch.designVersionId!)).toMatchObject({
      number: 3,
      reason: 'issue',
      document: design.document,
    })
  })

  it('keeps the batch when its design is deleted', async () => {
    const { project, design } = await seed(db)
    const batch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
    })
    await db.data.designs.delete(design.id)
    expect(await db.data.batches.get(batch.id)).toMatchObject({
      designId: null,
      designVersionId: null,
    })
  })
})

describe('cascades', () => {
  it('deleting a workspace removes everything in it', async () => {
    const { workspace, project, design } = await seed(db)
    const other = await seed(db, 'Other')
    await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['n'],
      rows: [{ n: '1' }],
    })
    await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
      rows: [{ values: { n: '1' } }],
    })
    await db.data.settings.set('theme', 'dark', workspace.id)
    await db.data.keys.create({
      workspaceId: workspace.id,
      label: 'K',
      publicKey: new Uint8Array([1]),
    })
    await db.data.workspaces.delete(workspace.id)

    for (const table of [
      'folders',
      'projects',
      'designs',
      'design_versions',
      'recipient_lists',
      'recipient_rows',
      'batches',
      'batch_rows',
      'keys',
    ]) {
      const expected = ['projects', 'designs'].includes(table) ? 1 : 0
      const row = await db.driver.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)
      expect(row?.n, table).toBe(expected)
    }
    expect(await db.data.settings.list(workspace.id)).toEqual([])
    expect(await db.data.projects.get(other.project.id)).not.toBeNull()
  })

  it('deleting a project removes its designs, lists and batches', async () => {
    const { project, design } = await seed(db)
    await db.data.batches.create({ projectId: project.id, kind: 'sample', designId: design.id })
    await db.data.projects.delete(project.id)
    expect(await db.data.designs.get(design.id)).toBeNull()
    expect(await db.data.batches.list(project.id)).toEqual([])
    expect(await db.data.designVersions.list(design.id)).toEqual([])
  })
})

describe('keys', () => {
  it('stores public keys only', async () => {
    const { workspace } = await seed(db)
    const key = await db.data.keys.create({
      workspaceId: workspace.id,
      label: 'Signing',
      publicKey: new Uint8Array([1, 2, 3]),
    })
    expect(key.algorithm).toBe('ed25519')
    expect([...key.publicKey]).toEqual([1, 2, 3])
    expect((await db.data.keys.rename(key.id, 'Renamed')).label).toBe('Renamed')
    await db.data.keys.delete(key.id)
    expect(await db.data.keys.list(workspace.id)).toEqual([])
  })
})

describe('settings', () => {
  it('keeps global and workspace values apart and upserts', async () => {
    const { workspace } = await seed(db)
    await db.data.settings.set('theme', 'light')
    await db.data.settings.set('theme', 'dark', workspace.id)
    await db.data.settings.set('theme', 'system')
    expect(await db.data.settings.get('theme')).toBe('system')
    expect(await db.data.settings.get('theme', workspace.id)).toBe('dark')
    expect(await db.data.settings.list()).toHaveLength(1)
    await db.data.settings.delete('theme')
    expect(await db.data.settings.get('theme')).toBeNull()
    expect(await db.data.settings.get('theme', workspace.id)).toBe('dark')
  })
})

describe('outbox', () => {
  it('queues, retries and removes events', async () => {
    const a = await db.data.outbox.enqueue('app_opened', { platform: 'web' })
    db.clock.advance(1)
    const b = await db.data.outbox.enqueue('generate', { count: 12 })
    expect((await db.data.outbox.due()).map((e) => e.id)).toEqual([a.id, b.id])
    await db.data.outbox.retryLater(a.id, db.clock.now() + 60_000)
    expect((await db.data.outbox.due()).map((e) => e.id)).toEqual([b.id])
    const later = await db.data.outbox.due({ now: db.clock.now() + 60_000 })
    expect(later.find((e) => e.id === a.id)?.attempts).toBe(1)
    await db.data.outbox.remove([a.id, b.id])
    expect(await db.data.outbox.count()).toBe(0)
    await expect(db.data.outbox.enqueue('Bad Kind', {})).rejects.toMatchObject({ code: 'invalid' })
  })

  it('prunes events past the age cap, then all but the newest', async () => {
    const ids: string[] = []
    for (let i = 0; i < 5; i++) {
      ids.push((await db.data.outbox.enqueue('generate', { count: i + 1 })).id)
      db.clock.advance(DAY)
    }
    expect(await db.data.outbox.prune({ before: START + DAY, keep: 10 })).toBe(1)
    expect(await db.data.outbox.prune({ before: START, keep: 2 })).toBe(2)
    expect((await db.data.outbox.due({ now: db.clock.now() })).map((e) => e.id)).toEqual(
      ids.slice(3),
    )
    expect(await db.data.outbox.prune({ before: START, keep: 2 })).toBe(0)
  })
})

describe('usage', () => {
  it('creates one random install ID and keeps it', async () => {
    const first = await db.data.usage.install()
    expect(first).toEqual({
      installId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
      createdAt: START,
      noticeShownAt: null,
      noticeDismissedAt: null,
      openedDay: null,
    })
    db.clock.advance(DAY)
    expect(await db.data.usage.install()).toEqual(first)
    const other = await setup()
    expect((await other.data.usage.install()).installId).not.toBe(first.installId)
    await other.driver.close()
  })

  it('keeps the first time the notice was shown and dismissed', async () => {
    const shown = await db.data.usage.noticeShown()
    expect(shown.noticeShownAt).toBe(START)
    db.clock.advance(1000)
    expect((await db.data.usage.noticeShown()).noticeShownAt).toBe(START)
    const dismissed = await db.data.usage.dismissNotice()
    expect(dismissed).toMatchObject({ noticeShownAt: START, noticeDismissedAt: START + 1000 })
    db.clock.advance(1000)
    expect((await db.data.usage.dismissNotice()).noticeDismissedAt).toBe(START + 1000)
  })

  it('claims app_opened once per day', async () => {
    expect(await db.data.usage.claimAppOpened('2026-01-01')).toBe(true)
    expect(await db.data.usage.claimAppOpened('2026-01-01')).toBe(false)
    expect(await db.data.usage.claimAppOpened('2026-01-02')).toBe(true)
    expect((await db.data.usage.install()).openedDay).toBe('2026-01-02')
    await expect(db.data.usage.claimAppOpened('today')).rejects.toMatchObject({ code: 'invalid' })
  })
})
