import { describe, expect, it } from 'vitest'
import { openLocalDatabase, type OpenResult, type ReadyDatabase } from './index.ts'

const filename = `/browser-test-${Date.now()}.sqlite3`

function ready(result: OpenResult): ReadyDatabase {
  if (result.kind !== 'ready') throw new Error(`Expected ready, got ${JSON.stringify(result)}`)
  return result
}

describe('openLocalDatabase (WASM on OPFS)', () => {
  it('writes, closes, reopens and reads back', async () => {
    const first = ready(await openLocalDatabase({ filename, requestPersistence: false }))
    expect(first.schemaVersion).toBeGreaterThan(0)
    const workspace = await first.data.workspaces.create({ name: 'Persisted' })
    const project = await first.data.projects.create({ workspaceId: workspace.id, name: 'P' })
    const rows = Array.from({ length: 20_000 }, (_, i) => ({ name: `R${i}` }))
    const list = await first.data.recipients.createList({
      projectId: project.id,
      name: 'Big',
      columns: ['name'],
      rows,
    })
    expect(list.rowCount).toBe(20_000)
    await first.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes: new Uint8Array([1, 2, 3]),
    })
    const [photo] = await first.data.recipients.putPhotos(list.id, [
      {
        fileName: 'Ada.png',
        mime: 'image/png',
        bytes: new Uint8Array([4, 5]),
        width: 2,
        height: 2,
      },
    ])
    await first.data.recipients.updateList(list.id, {
      fieldMap: { name: 'recipient' },
      source: { kind: 'csv', name: 'big.csv' },
    })
    await first.close()
    await expect(first.data.workspaces.list()).rejects.toMatchObject({ code: 'closed' })

    const second = ready(await openLocalDatabase({ filename, requestPersistence: false }))
    const found = await second.data.workspaces.get(workspace.id)
    expect(found?.name).toBe('Persisted')
    expect(await second.data.recipients.getList(list.id)).toMatchObject({
      rowCount: 20_000,
      photoCount: 1,
      fieldMap: { name: 'recipient' },
      source: { kind: 'csv', name: 'big.csv' },
    })
    const [byKey] = await second.data.recipients.photosByKeys(list.id, ['ada.PNG'])
    expect(byKey?.id).toBe(photo!.id)
    expect(await second.data.recipients.photoBytes(photo!.id)).toEqual(new Uint8Array([4, 5]))

    const archive = await second.local.backup.exportWorkspace(workspace.id)
    expect(archive).toBeInstanceOf(Uint8Array)
    const imported = await second.local.backup.importWorkspace(
      new Blob([archive as Uint8Array<ArrayBuffer>]),
    )
    expect(imported.remapped).toBe(true)
    const summary = await second.local.stats.summary()
    expect(summary.workspaces.length).toBeGreaterThanOrEqual(2)
    expect(await second.storageEstimate()).toMatchObject({ usage: expect.any(Number) })

    await expect(second.data.workspaces.rename('missing', 'x')).rejects.toMatchObject({
      code: 'not-found',
      name: 'StorageError',
    })
    await second.close()
  })

  it('lets one tab hold the database and hands it over on "Use here"', async () => {
    const a = ready(await openLocalDatabase({ filename, requestPersistence: false }))
    const lost = new Promise<{ takeOver(): Promise<OpenResult> }>((resolve) =>
      a.onLockLost(resolve),
    )

    const blocked = await openLocalDatabase({ filename, requestPersistence: false })
    expect(blocked.kind).toBe('busy')
    if (blocked.kind !== 'busy') return

    const b = ready(await blocked.takeOver())
    const event = await lost
    await expect(a.data.workspaces.list()).rejects.toMatchObject({ code: 'lock-lost' })
    const workspace = await b.data.workspaces.create({ name: 'From B' })

    const bLost = new Promise<void>((resolve) => b.onLockLost(() => resolve()))
    const back = ready(await event.takeOver())
    await bLost
    expect((await back.data.workspaces.get(workspace.id))?.name).toBe('From B')
    await back.close()
  })
})
