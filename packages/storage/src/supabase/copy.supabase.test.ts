import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { WorkspaceContent } from '../data-source.ts'
import { setup, type TestDatabase } from '../testing/setup.ts'
import { dispose, signUp, type TestUser } from '../testing/supabase.ts'
import { copyProjectToTeam, type CopyProgress } from './copy.ts'

let owner: TestUser
let teamId: string
let db: TestDatabase

beforeAll(async () => {
  owner = await signUp('Copier')
  teamId = (await owner.services.teams.list())[0]!.id
})
afterAll(() => dispose(null, owner))
afterEach(() => db?.driver.close())

const bytes = (seed: number, length = 32) =>
  Uint8Array.from({ length }, (_, i) => (seed * 31 + i) % 256)

async function personalProject() {
  db = await setup()
  const data = db.data
  const workspace = await data.workspaces.create({ name: 'Mine' })
  const project = await data.projects.create({ workspaceId: workspace.id, name: 'Graduation' })
  const background = await data.assets.create({
    workspaceId: workspace.id,
    kind: 'template',
    name: 'Frame',
    mime: 'image/png',
    bytes: bytes(1),
  })
  const font = await data.assets.create({
    workspaceId: workspace.id,
    kind: 'font',
    name: 'Serif',
    mime: 'font/ttf',
    bytes: bytes(2),
  })
  await data.assets.create({
    workspaceId: workspace.id,
    kind: 'image',
    name: 'Unused',
    mime: 'image/png',
    bytes: bytes(3),
  })
  const list = await data.recipients.createList({
    projectId: project.id,
    name: 'Class of 2026',
    columns: ['Name', 'Photo'],
    rows: [{ Name: 'Ada', Photo: 'ada.png' }, { Name: 'Bo' }],
    fieldMap: { Name: 'name', Photo: 'photo' },
    source: { kind: 'xlsx', name: 'class.xlsx', sheet: 'Sheet1' },
  })
  await data.recipients.putPhotos(list.id, [
    { fileName: 'Ada.png', mime: 'image/png', bytes: bytes(4), width: 2, height: 3 },
  ])
  const document = {
    page: { background: { kind: 'image', asset: background.sha256, fit: 'cover' } },
    elements: [{ id: 'e1', font: { family: `asset:${font.sha256}` } }],
    meta: { listId: list.id, projectId: project.id },
  }
  const design = await data.designs.create({ projectId: project.id, name: 'Front', document })
  await data.designVersions.save(design.id, { label: 'Draft' })
  await data.designs.update(design.id, { document: { ...document, v: 2 } })
  await data.batches.create({ projectId: project.id, kind: 'plain', designId: design.id })
  return { data, project, list, design, background, font }
}

describe('copyProjectToTeam', () => {
  it('copies designs, versions, lists, photos and assets, not batches', async () => {
    const source = await personalProject()
    const progress: CopyProgress[] = []
    const result = await copyProjectToTeam(source.data, source.project.id, owner.services, teamId, {
      onProgress: (p) => progress.push(p),
    })
    expect(result).toMatchObject({ designs: 1, lists: 1, rows: 2, photos: 1, assets: 2 })
    expect(progress.at(-1)).toEqual({ phase: 'done', done: 5, total: 5 })
    expect(progress.map((p) => p.phase)).toContain('photos')

    const team = owner.services.content(teamId)
    const project = result.project
    expect(project).toMatchObject({ name: 'Graduation', workspaceId: teamId, folderId: null })
    expect(project.id).not.toBe(source.project.id)

    const [list] = await team.recipients.lists(project.id)
    expect(list).toMatchObject({
      name: 'Class of 2026',
      rowCount: 2,
      photoCount: 1,
      fieldMap: { Name: 'name', Photo: 'photo' },
      source: { kind: 'xlsx', name: 'class.xlsx', sheet: 'Sheet1' },
    })
    expect((await team.recipients.rows(list!.id)).map((r) => r.values)).toEqual([
      { Name: 'Ada', Photo: 'ada.png' },
      { Name: 'Bo' },
    ])
    const [photo] = await team.recipients.photos(list!.id)
    expect(photo).toMatchObject({ fileKey: 'ada.png', fileName: 'Ada.png', width: 2, height: 3 })
    expect(await team.recipients.photoBytes(photo!.id)).toEqual(bytes(4))

    const [design] = await team.designs.list(project.id)
    expect(design!.document).toMatchObject({
      v: 2,
      page: { background: { asset: source.background.sha256 } },
      elements: [{ font: { family: `asset:${source.font.sha256}` } }],
      meta: { listId: list!.id, projectId: project.id },
    })
    const versions = await team.designVersions.list(design!.id)
    expect(versions.map((v) => [v.number, v.reason, v.label, v.pinned])).toEqual([
      [2, 'issue', null, false],
      [1, 'manual', 'Draft', false],
    ])
    const first = await team.designVersions.get(versions[1]!.id)
    expect(first?.document).toMatchObject({ meta: { listId: list!.id } })

    const assets = await team.assets.list(teamId)
    expect(assets.map((a) => [a.kind, a.name]).sort()).toEqual([
      ['font', 'Serif'],
      ['template', 'Frame'],
    ])
    const frame = assets.find((a) => a.kind === 'template')!
    expect(await team.assets.bytes(frame.id)).toEqual(bytes(1))
    expect(await team.batches.list(project.id)).toEqual([])

    // One-way: the source is unchanged.
    expect(await source.data.batches.list(source.project.id)).toHaveLength(1)
    expect((await source.data.designs.get(source.design.id))?.document).toMatchObject({
      meta: { listId: source.list.id },
    })

    // A second copy reuses the team's assets and stored files.
    const again = await copyProjectToTeam(source.data, source.project.id, owner.services, teamId, {
      name: 'Graduation (2)',
    })
    expect(again.assets).toBe(0)
    expect(await team.assets.list(teamId)).toHaveLength(2)
  })

  it('checks limits before writing anything', async () => {
    const source = await personalProject()
    const before = await owner.services.content(teamId).projects.list(teamId)
    const tight = {
      ...owner.services,
      limits: {
        usage: owner.services.limits.usage.bind(owner.services.limits),
        limits: async () => ({ ...(await owner.services.limits.limits()), recipientRows: 1 }),
      },
    }
    await expect(
      copyProjectToTeam(source.data, source.project.id, tight, teamId),
    ).rejects.toMatchObject({ code: 'limit', reason: 'recipient_row_limit' })
    expect(await owner.services.content(teamId).projects.list(teamId)).toHaveLength(before.length)
  })

  it('removes the partial copy when a step fails', async () => {
    const source = await personalProject()
    const fresh = await owner.services.teams.create('Fresh')
    const broken: WorkspaceContent = {
      ...source.data,
      recipients: {
        ...source.data.recipients,
        lists: (id) => source.data.recipients.lists(id),
        rows: (id, page) => source.data.recipients.rows(id, page),
        photos: (id) => source.data.recipients.photos(id),
        photoBytes: async () => {
          throw new Error('disk gone')
        },
      },
    }
    await expect(
      copyProjectToTeam(broken, source.project.id, owner.services, fresh.id, { name: 'Broken' }),
    ).rejects.toMatchObject({ name: 'StorageError', code: 'internal' })
    const team = owner.services.content(fresh.id)
    expect(await team.projects.list(fresh.id)).toEqual([])
    expect(await team.assets.list(fresh.id)).toEqual([])
    expect(await owner.services.limits.usage(fresh.id)).toMatchObject({
      storageBytes: 0,
      recipientRows: 0,
    })
    await owner.services.teams.delete(fresh.id)
  })

  it('refuses viewers', async () => {
    const source = await personalProject()
    const viewer = await signUp('Watcher')
    const { token } = await owner.services.invites.create(teamId, 'viewer')
    await viewer.services.invites.accept(token)
    await expect(
      copyProjectToTeam(source.data, source.project.id, viewer.services, teamId),
    ).rejects.toMatchObject({ code: 'forbidden' })
    await dispose(null, viewer)
  })
})
