import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DAY, seed, setup, type TestDatabase } from '../testing/setup.ts'
import type { RecipientPhotoInput } from '../types.ts'

let db: TestDatabase

beforeEach(async () => {
  db = await setup()
})
afterEach(() => db.driver.close())

function photo(fileName: string, bytes: number[]): RecipientPhotoInput {
  return { fileName, mime: 'image/png', bytes: new Uint8Array(bytes), width: 4, height: 3 }
}

async function blobCount(): Promise<number> {
  return (await db.driver.get<{ n: number }>('SELECT count(*) AS n FROM asset_blobs'))?.n ?? -1
}

async function issued(name = 'One') {
  const { workspace, project, design } = await seed(db, name)
  const list = await db.data.recipients.createList({
    projectId: project.id,
    name: 'People',
    columns: ['name', 'photo'],
    rows: [{ name: 'Ada', photo: 'ada.png' }],
  })
  const [ada, grace] = await db.data.recipients.putPhotos(list.id, [
    photo('Ada.png', [1, 2, 3]),
    photo('Grace.png', [4, 5]),
  ])
  const batch = await db.data.batches.create({
    projectId: project.id,
    kind: 'plain',
    designId: design.id,
    recipientListId: list.id,
    rows: [{ values: { name: 'Ada', photo: 'ada.png' } }],
    photoIds: [ada!.id],
  })
  return { workspace, project, list, batch, ada: ada!, grace: grace! }
}

describe('batch photos', () => {
  it('keeps references to the photos its rows used, without copying bytes', async () => {
    const { batch, ada } = await issued()
    expect(await db.data.batches.photos(batch.id)).toEqual([
      {
        batchId: batch.id,
        fileKey: ada.fileKey,
        fileName: 'Ada.png',
        mime: 'image/png',
        size: 3,
        width: 4,
        height: 3,
        sha256: ada.sha256,
      },
    ])
    expect(await db.data.batches.photoBytes(batch.id, ada.fileKey)).toEqual(
      new Uint8Array([1, 2, 3]),
    )
    expect(await blobCount()).toBe(2)
  })

  it('still serves a photo after the list photo is deleted or replaced', async () => {
    const { list, batch, ada } = await issued()
    await db.data.recipients.deletePhotos([ada.id])
    expect(await db.data.batches.photoBytes(batch.id, ada.fileKey)).toEqual(
      new Uint8Array([1, 2, 3]),
    )
    await db.data.recipients.putPhotos(list.id, [photo('Ada.png', [9, 9])])
    expect(await db.data.batches.photoBytes(batch.id, ada.fileKey)).toEqual(
      new Uint8Array([1, 2, 3]),
    )
    await db.data.recipients.deleteList(list.id)
    expect(await db.data.batches.photoBytes(batch.id, ada.fileKey)).toEqual(
      new Uint8Array([1, 2, 3]),
    )
    expect(await blobCount()).toBe(1)
  })

  it('adds photos with rows and keeps the first photo for a file key', async () => {
    const { list, batch, ada, grace } = await issued()
    const [newer] = await db.data.recipients.putPhotos(list.id, [photo('Ada.png', [7])])
    await db.data.batches.addRows(batch.id, [{ values: { name: 'Grace' } }], [grace.id, newer!.id])
    const photos = await db.data.batches.photos(batch.id)
    expect(photos.map((p) => [p.fileName, p.sha256])).toEqual([
      ['Ada.png', ada.sha256],
      ['Grace.png', grace.sha256],
    ])
    expect((await db.data.batches.get(batch.id))?.rowCount).toBe(2)
  })

  it('rejects unknown photos and photos of another project', async () => {
    const { batch } = await issued()
    const other = await issued('Two')
    await expect(db.data.batches.addRows(batch.id, [], [other.ada.id])).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(
      db.data.batches.addRows(batch.id, [], ['0190a000-0000-7000-8000-00000000ffff']),
    ).rejects.toMatchObject({ code: 'not-found' })
    await expect(db.data.batches.addRows(batch.id, [], 'x' as never)).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(db.data.batches.photoBytes(batch.id, 'missing.png')).rejects.toMatchObject({
      code: 'not-found',
    })
  })

  it('frees the bytes when the batch is deleted and the list photo is gone', async () => {
    const { batch, ada, grace } = await issued()
    await db.data.recipients.deletePhotos([ada.id, grace.id])
    expect(await blobCount()).toBe(1)
    await db.data.batches.delete(batch.id)
    expect(await blobCount()).toBe(0)
    expect(await db.driver.get('SELECT 1 FROM batch_photos')).toBeUndefined()
  })

  it('keeps the bytes when the batch is deleted but the list still has the photo', async () => {
    const { batch, ada } = await issued()
    await db.data.batches.delete(batch.id)
    expect(await db.data.recipients.photoBytes(ada.id)).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('drops them when retention purges the batch rows', async () => {
    const { workspace, batch, ada, grace } = await issued()
    await db.data.recipients.deletePhotos([ada.id, grace.id])
    await db.local.retention.setDays(workspace.id, 1)
    const result = await db.local.retention.purge(db.clock.now() + 2 * DAY)
    expect(result).toMatchObject({ batches: 1, batchRows: 1 })
    expect(await db.data.batches.photos(batch.id)).toEqual([])
    expect(await blobCount()).toBe(0)
  })

  it('goes with the project', async () => {
    const { project, ada, grace } = await issued()
    await db.data.recipients.deletePhotos([ada.id, grace.id])
    await db.data.projects.delete(project.id)
    expect(await db.driver.get('SELECT 1 FROM batch_photos')).toBeUndefined()
    expect(await blobCount()).toBe(0)
  })
})
