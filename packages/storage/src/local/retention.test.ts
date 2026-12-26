import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDeviceDatabase } from '../open.ts'
import { DAY, seed, setup, type TestDatabase } from '../testing/setup.ts'

let db: TestDatabase

beforeEach(async () => {
  db = await setup()
})
afterEach(() => db.driver.close())

describe('remove recipients after N days', () => {
  it('is off by default and validates the number of days', async () => {
    const { workspace } = await seed(db)
    expect(await db.local.retention.getDays(workspace.id)).toBeNull()
    await expect(db.local.retention.setDays(workspace.id, 0)).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(db.local.retention.setDays(workspace.id, 1.5)).rejects.toMatchObject({
      code: 'invalid',
    })
    await db.local.retention.setDays(workspace.id, 30)
    expect(await db.local.retention.getDays(workspace.id)).toBe(30)
    await db.local.retention.setDays(workspace.id, null)
    expect(await db.local.retention.getDays(workspace.id)).toBeNull()
  })

  it('purges old batch rows and idle recipient lists in that workspace only', async () => {
    const { workspace, project } = await seed(db)
    const other = await seed(db, 'Other')
    const row = { values: { name: 'A' } }
    const oldBatch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      rows: [row],
    })
    const otherBatch = await db.data.batches.create({
      projectId: other.project.id,
      kind: 'plain',
      rows: [row],
    })
    const idleList = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Idle',
      columns: ['name'],
      rows: [{ name: 'A' }, { name: 'B' }],
    })
    const activeList = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Active',
      columns: ['name'],
      rows: [{ name: 'C' }],
    })
    const image = (fileName: string, bytes: number[]) => ({
      fileName,
      mime: 'image/png',
      bytes: new Uint8Array(bytes),
      width: 1,
      height: 1,
    })
    const logo = await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes: new Uint8Array([1]),
    })
    await db.data.recipients.putPhotos(idleList.id, [image('a.png', [1]), image('b.png', [2])])
    const [kept] = await db.data.recipients.putPhotos(activeList.id, [image('c.png', [3])])

    db.clock.advance(10 * DAY)
    await db.data.recipients.appendRows(activeList.id, [{ name: 'D' }])
    const newBatch = await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      rows: [row],
    })
    db.clock.advance(1)

    await db.local.retention.setDays(workspace.id, 10)
    const result = await db.local.retention.purge()
    expect(result).toEqual({
      batches: 1,
      batchRows: 1,
      recipientLists: 1,
      recipientRows: 2,
      recipientPhotos: 2,
    })

    const purged = await db.data.batches.get(oldBatch.id)
    expect(purged).toMatchObject({ rowCount: 1, purgedAt: db.clock.now() })
    expect(await db.data.batches.rows(oldBatch.id)).toEqual([])
    expect(await db.data.batches.rows(newBatch.id)).toHaveLength(1)
    expect(await db.data.batches.rows(otherBatch.id)).toHaveLength(1)
    expect(await db.data.recipients.getList(idleList.id)).toMatchObject({
      rowCount: 0,
      purgedAt: db.clock.now(),
      columns: ['name'],
    })
    expect((await db.data.recipients.getList(activeList.id))?.rowCount).toBe(2)
    expect(await db.data.recipients.photos(idleList.id)).toEqual([])
    expect(await db.data.recipients.photos(activeList.id)).toEqual([kept])
    const blobs = await db.driver.get<{ n: number }>('SELECT count(*) AS n FROM asset_blobs')
    expect(blobs?.n).toBe(2)
    expect(await db.data.assets.bytes(logo.id)).toEqual(new Uint8Array([1]))

    expect(await db.local.retention.purge()).toEqual({
      batches: 0,
      batchRows: 0,
      recipientLists: 0,
      recipientRows: 0,
      recipientPhotos: 0,
    })
    const refilled = await db.data.recipients.replaceRows(idleList.id, [{ name: 'New' }])
    expect(refilled.purgedAt).toBeNull()
  })

  it('purges photos added to a list after it was purged', async () => {
    const { workspace, project } = await seed(db)
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['name'],
    })
    await db.local.retention.setDays(workspace.id, 1)
    db.clock.advance(2 * DAY)
    expect((await db.local.retention.purge()).recipientLists).toBe(1)
    const bytes = new Uint8Array([5])
    await db.data.recipients.putPhotos(list.id, [
      { fileName: 'a.png', mime: 'image/png', bytes, width: 1, height: 1 },
    ])
    expect((await db.data.recipients.getList(list.id))?.purgedAt).toBeNull()
    db.clock.advance(2 * DAY)
    expect((await db.local.retention.purge()).recipientPhotos).toBe(1)
  })

  it('runs when the database opens', async () => {
    const { workspace, project } = await seed(db)
    await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      rows: [{ values: { name: 'A' } }],
    })
    await db.local.retention.setDays(workspace.id, 1)
    const reopened = await openDeviceDatabase(db.driver, { now: () => db.clock.now() + 2 * DAY })
    expect(reopened.purged.batchRows).toBe(1)
  })
})
