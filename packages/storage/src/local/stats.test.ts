import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seed, setup, type TestDatabase } from '../testing/setup.ts'

let db: TestDatabase

beforeEach(async () => {
  db = await setup()
})
afterEach(() => db.driver.close())

describe('stats.summary', () => {
  it('counts rows and bytes per workspace', async () => {
    const { workspace, project, design } = await seed(db)
    await db.data.workspaces.create({ name: 'Empty' })
    await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'font',
      name: 'F',
      mime: 'font/ttf',
      bytes: new Uint8Array(100),
    })
    await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['n'],
      rows: [{ n: '1' }, { n: '2' }],
    })
    await db.data.batches.create({
      projectId: project.id,
      kind: 'plain',
      designId: design.id,
      rows: [{ values: { n: '1' } }],
    })

    const summary = await db.local.stats.summary()
    expect(summary.databaseBytes).toBeGreaterThan(0)
    expect(summary.workspaces).toHaveLength(2)
    const [main, empty] = summary.workspaces
    expect(main).toMatchObject({
      workspaceId: workspace.id,
      assetBytes: 100,
      counts: {
        folders: 0,
        projects: 1,
        designs: 1,
        designVersions: 1,
        assets: 1,
        recipientLists: 1,
        recipientRows: 2,
        batches: 1,
        batchRows: 1,
        keys: 0,
      },
    })
    expect(main!.dataBytes).toBeGreaterThan(0)
    expect(empty).toMatchObject({ name: 'Empty', assetBytes: 0, dataBytes: 0 })
  })
})
