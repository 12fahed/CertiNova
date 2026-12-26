import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DAY, seed, setup, type TestDatabase } from '../testing/setup.ts'
import type { RecipientPhotoInput } from '../types.ts'
import { MAX_PHOTO_BYTES, photoFileKey } from './recipients.ts'

let db: TestDatabase

beforeEach(async () => {
  db = await setup()
})
afterEach(() => db.driver.close())

function photo(fileName: string, bytes: number[], size = 10): RecipientPhotoInput {
  return { fileName, mime: 'image/jpeg', bytes: new Uint8Array(bytes), width: size, height: size }
}

async function blobCount(): Promise<number> {
  return (await db.driver.get<{ n: number }>('SELECT count(*) AS n FROM asset_blobs'))?.n ?? -1
}

async function makeList(name = 'People') {
  const { workspace, project } = await seed(db)
  const list = await db.data.recipients.createList({ projectId: project.id, name, columns: ['n'] })
  return { workspace, project, list }
}

describe('recipient list field map and source', () => {
  it('round-trips, updates and clears them', async () => {
    const { project } = await seed(db)
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Attendees',
      columns: ['Full Name', 'Email'],
      fieldMap: { ' Full Name ': 'name', Email: null },
      source: { kind: 'xlsx', name: 'participants.xlsx', sheet: 'Sheet1' },
    })
    expect(list).toMatchObject({
      fieldMap: { 'Full Name': 'name', Email: null },
      source: { kind: 'xlsx', name: 'participants.xlsx', sheet: 'Sheet1' },
      photoCount: 0,
    })
    expect(await db.data.recipients.getList(list.id)).toEqual(list)

    const plain = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Plain',
      columns: ['n'],
    })
    expect(plain).toMatchObject({ fieldMap: {}, source: null })

    const renamed = await db.data.recipients.updateList(list.id, { name: 'Renamed' })
    expect(renamed).toMatchObject({ fieldMap: list.fieldMap, source: list.source })
    const remapped = await db.data.recipients.updateList(list.id, {
      fieldMap: { Email: 'email' },
      source: { kind: 'sheet', url: 'https://docs.example.org/d/1' },
    })
    expect(remapped).toMatchObject({
      fieldMap: { Email: 'email' },
      source: { kind: 'sheet', url: 'https://docs.example.org/d/1' },
    })
    const cleared = await db.data.recipients.updateList(list.id, { source: null })
    expect(cleared).toMatchObject({ fieldMap: { Email: 'email' }, source: null })
  })

  it('keeps a column called __proto__ as data', async () => {
    const { list } = await makeList()
    const map = JSON.parse('{"__proto__": "photo"}') as Record<string, string>
    const updated = await db.data.recipients.updateList(list.id, { fieldMap: map })
    expect(Object.keys(updated.fieldMap)).toEqual(['__proto__'])
  })

  it.each([
    ['a field map that is a list', { fieldMap: ['a'] }],
    ['a field map with a number', { fieldMap: { a: 1 } }],
    ['a field map with an empty column', { fieldMap: { ' ': 'name' } }],
    ['a field map with duplicate columns', { fieldMap: { a: 'x', ' a': 'y' } }],
    ['an unknown source kind', { source: { kind: 'pdf' } }],
    ['a source with an extra field', { source: { kind: 'csv', path: '/tmp/x' } }],
    ['a source with an empty name', { source: { kind: 'csv', name: '' } }],
    ['a source link that is not http', { source: { kind: 'sheet', url: 'javascript:alert(1)' } }],
    ['a source that is text', { source: 'csv' }],
  ])('rejects %s', async (_, patch) => {
    const { list } = await makeList()
    await expect(db.data.recipients.updateList(list.id, patch as never)).rejects.toMatchObject({
      code: 'invalid',
    })
    await expect(
      db.data.recipients.createList({
        projectId: list.projectId,
        name: 'X',
        columns: ['a'],
        ...(patch as object),
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    expect(await db.data.recipients.getList(list.id)).toMatchObject({ fieldMap: {}, source: null })
  })
})

describe('recipient photos', () => {
  it('normalises file names into keys', () => {
    expect(photoFileKey('  Ada LOVELACE.JPG ')).toBe('ada lovelace.jpg')
    expect(photoFileKey('photos/2026/ada.png')).toBe('ada.png')
    expect(photoFileKey('C:\\photos\\Ada.png')).toBe('ada.png')
    expect(photoFileKey('Jose\u0301.jpg')).toBe(photoFileKey('JOSÉ.jpg'))
    expect(photoFileKey('folder/')).toBe('')
  })

  it('stores photos without bytes in summaries and reads the bytes back', async () => {
    const { list } = await makeList()
    db.clock.advance(DAY)
    const stored = await db.data.recipients.putPhotos(list.id, [
      photo('Grace.PNG', [1, 2, 3], 20),
      photo('ada.jpg', [4, 5]),
    ])
    expect(stored.map((p) => [p.fileKey, p.fileName, p.size, p.width])).toEqual([
      ['grace.png', 'Grace.PNG', 3, 20],
      ['ada.jpg', 'ada.jpg', 2, 10],
    ])
    expect(stored[0]).not.toHaveProperty('bytes')
    expect(stored[0]!.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect((await db.data.recipients.photos(list.id)).map((p) => p.fileKey)).toEqual([
      'ada.jpg',
      'grace.png',
    ])
    expect(await db.data.recipients.photoBytes(stored[0]!.id)).toEqual(new Uint8Array([1, 2, 3]))
    expect(await db.data.recipients.getList(list.id)).toMatchObject({
      photoCount: 2,
      updatedAt: list.updatedAt + DAY,
    })
    await expect(db.data.recipients.photoBytes('missing')).rejects.toMatchObject({
      code: 'not-found',
    })
  })

  it('replaces by key, keeps the ID and frees bytes nothing uses', async () => {
    const { list } = await makeList()
    const [first] = await db.data.recipients.putPhotos(list.id, [photo('Ada.jpg', [1])])
    expect(await blobCount()).toBe(1)
    db.clock.advance(1000)
    const [second] = await db.data.recipients.putPhotos(list.id, [photo('ADA.JPG', [2], 30)])
    expect(second).toMatchObject({
      id: first!.id,
      fileKey: 'ada.jpg',
      fileName: 'ADA.JPG',
      width: 30,
      createdAt: first!.createdAt + 1000,
    })
    expect(second!.sha256).not.toBe(first!.sha256)
    expect(await blobCount()).toBe(1)
    expect(await db.data.recipients.photoBytes(first!.id)).toEqual(new Uint8Array([2]))
  })

  it('lets the last of two inputs with one key win and returns one result per input', async () => {
    const { list } = await makeList()
    const stored = await db.data.recipients.putPhotos(list.id, [
      photo('a.jpg', [1]),
      photo('b.jpg', [2]),
      photo('A.jpg', [3]),
    ])
    expect(stored).toHaveLength(3)
    expect(stored[0]).toEqual(stored[2])
    expect(stored[0]!.fileName).toBe('A.jpg')
    expect(await db.data.recipients.photos(list.id)).toHaveLength(2)
    expect(await blobCount()).toBe(2)
  })

  it('looks up photos by file name in one call', async () => {
    const { list } = await makeList()
    const other = await db.data.recipients.createList({
      projectId: list.projectId,
      name: 'Other',
      columns: ['n'],
    })
    await db.data.recipients.putPhotos(other.id, [photo('grace.jpg', [9])])
    const [ada] = await db.data.recipients.putPhotos(list.id, [photo('ada.jpg', [1])])
    const found = await db.data.recipients.photosByKeys(list.id, [
      ' ADA.jpg',
      'grace.jpg',
      'photos/ada.jpg',
      '',
    ])
    expect(found).toEqual([ada, null, ada, null])
    expect(await db.data.recipients.photosByKeys(list.id, [])).toEqual([])
  })

  it('deletes photos and keeps bytes another photo or an asset still uses', async () => {
    const { workspace, list } = await makeList()
    const asset = await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes: new Uint8Array([7, 7]),
    })
    const other = await db.data.recipients.createList({
      projectId: list.projectId,
      name: 'Other',
      columns: ['n'],
    })
    const [a, b, c] = await db.data.recipients.putPhotos(list.id, [
      photo('a.jpg', [7, 7]),
      photo('b.jpg', [8]),
      photo('c.jpg', [9]),
    ])
    const [d] = await db.data.recipients.putPhotos(other.id, [photo('d.jpg', [8])])
    expect(a!.sha256).toBe(asset.sha256)
    expect(await blobCount()).toBe(3)

    await db.data.recipients.deletePhotos([a!.id, b!.id, c!.id, 'missing'])
    expect(await db.data.recipients.photos(list.id)).toEqual([])
    expect(await blobCount()).toBe(2)
    expect(await db.data.assets.bytes(asset.id)).toEqual(new Uint8Array([7, 7]))
    expect(await db.data.recipients.photoBytes(d!.id)).toEqual(new Uint8Array([8]))

    await db.data.assets.delete(asset.id)
    expect(await blobCount()).toBe(1)
    await db.data.recipients.deletePhotos([d!.id])
    expect(await blobCount()).toBe(0)
  })

  it('deleting a list, project or workspace removes its photos and frees their bytes', async () => {
    const { workspace, project, list } = await makeList()
    await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes: new Uint8Array([1]),
    })
    await db.data.recipients.putPhotos(list.id, [photo('a.jpg', [1]), photo('b.jpg', [2])])
    await db.data.recipients.deleteList(list.id)
    const photos = await db.driver.get<{ n: number }>('SELECT count(*) AS n FROM recipient_photos')
    expect(photos?.n).toBe(0)
    expect(await blobCount()).toBe(1)

    const again = await db.data.recipients.createList({
      projectId: project.id,
      name: 'Again',
      columns: ['n'],
    })
    await db.data.recipients.putPhotos(again.id, [photo('c.jpg', [3])])
    expect(await blobCount()).toBe(2)
    await db.data.projects.delete(project.id)
    expect(await blobCount()).toBe(1)

    const folder = await db.data.folders.create({ workspaceId: workspace.id, name: 'F' })
    const inFolder = await db.data.projects.create({
      workspaceId: workspace.id,
      name: 'In folder',
      folderId: folder.id,
    })
    const nested = await db.data.recipients.createList({
      projectId: inFolder.id,
      name: 'Nested',
      columns: ['n'],
    })
    await db.data.recipients.putPhotos(nested.id, [photo('d.jpg', [4])])
    await db.data.folders.delete(folder.id)
    expect(await blobCount()).toBe(1)

    const last = await db.data.projects.create({ workspaceId: workspace.id, name: 'Last' })
    const lastList = await db.data.recipients.createList({
      projectId: last.id,
      name: 'L',
      columns: ['n'],
    })
    await db.data.recipients.putPhotos(lastList.id, [photo('e.jpg', [5])])
    await db.data.workspaces.delete(workspace.id)
    expect(await blobCount()).toBe(0)
  })

  it('validates photos before writing any', async () => {
    const { list } = await makeList()
    const bad: [string, Partial<RecipientPhotoInput>][] = [
      ['no name part', { fileName: 'photos/' }],
      ['an empty name', { fileName: '  ' }],
      ['a type that is not an image', { mime: 'application/pdf' }],
      ['bytes that are not a Uint8Array', { bytes: [1, 2] as unknown as Uint8Array }],
      ['too many bytes', { bytes: new Uint8Array(MAX_PHOTO_BYTES + 1) }],
      ['a width of 0', { width: 0 }],
      ['a fractional height', { height: 1.5 }],
    ]
    for (const [what, change] of bad) {
      await expect(
        db.data.recipients.putPhotos(list.id, [
          photo('ok.jpg', [1]),
          { ...photo('x.jpg', [2]), ...change },
        ]),
        what,
      ).rejects.toMatchObject({ code: 'invalid' })
    }
    await expect(
      db.data.recipients.putPhotos('missing', [photo('a.jpg', [1])]),
    ).rejects.toMatchObject({ code: 'not-found' })
    expect(await db.data.recipients.photos(list.id)).toEqual([])
    expect(await blobCount()).toBe(0)
  })
})
