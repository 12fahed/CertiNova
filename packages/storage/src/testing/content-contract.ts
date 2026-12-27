import { describe, expect, it } from 'vitest'
import type { WorkspaceContent } from '../data-source.ts'

export interface ContractTarget {
  content: WorkspaceContent
  workspaceId: string
}

const png = (seed: number) => Uint8Array.of(0x89, 0x50, 0x4e, 0x47, seed, seed + 1, seed + 2)

/**
 * Behaviour every workspace adapter shares: the device (SQLite) and team (Supabase) adapters run
 * the same expectations. `target` gives a fresh, empty workspace whose user may issue batches.
 */
export function describeContentContract(name: string, target: () => Promise<ContractTarget>): void {
  async function project(t: ContractTarget, label = 'Event') {
    return t.content.projects.create({ workspaceId: t.workspaceId, name: label })
  }

  describe(`${name}: workspace content`, () => {
    it('nests folders, sorts them by name and blocks cycles', async () => {
      const t = await target()
      const { folders, projects } = t.content
      const b = await folders.create({ workspaceId: t.workspaceId, name: 'b' })
      const a = await folders.create({ workspaceId: t.workspaceId, name: 'A', parentId: b.id })
      const c = await folders.create({ workspaceId: t.workspaceId, name: 'C', parentId: a.id })
      expect((await folders.list(t.workspaceId)).map((f) => f.name)).toEqual(['A', 'b', 'C'])
      await expect(folders.update(b.id, { parentId: c.id })).rejects.toMatchObject({
        code: 'invalid',
      })
      const moved = await folders.update(c.id, { parentId: null, name: 'C2' })
      expect(moved).toMatchObject({ parentId: null, name: 'C2', workspaceId: t.workspaceId })
      const inner = await projects.create({
        workspaceId: t.workspaceId,
        name: 'In',
        folderId: a.id,
      })
      await folders.delete(b.id)
      expect(await folders.get(a.id)).toBeNull()
      expect(await projects.get(inner.id)).toBeNull()
      expect((await folders.list(t.workspaceId)).map((f) => f.id)).toEqual([c.id])
    })

    it('filters projects by folder and moves them', async () => {
      const t = await target()
      const top = await project(t, 'Top')
      const folder = await t.content.folders.create({ workspaceId: t.workspaceId, name: 'F' })
      const nested = await t.content.projects.create({
        workspaceId: t.workspaceId,
        name: '  Nested  ',
        folderId: folder.id,
      })
      expect(nested.name).toBe('Nested')
      const ids = async (folderId?: string | null) =>
        (
          await t.content.projects.list(
            t.workspaceId,
            folderId === undefined ? undefined : { folderId },
          )
        )
          .map((p) => p.id)
          .sort()
      expect(await ids(null)).toEqual([top.id])
      expect(await ids(folder.id)).toEqual([nested.id])
      expect(await ids()).toEqual([top.id, nested.id].sort())
      const moved = await t.content.projects.update(nested.id, { folderId: null, name: 'Out' })
      expect(moved).toMatchObject({ folderId: null, name: 'Out' })
      await expect(
        t.content.projects.create({ workspaceId: t.workspaceId, name: ' ' }),
      ).rejects.toMatchObject({ code: 'invalid' })
    })

    it('stores design documents and versions', async () => {
      const t = await target()
      const { designs, designVersions: versions } = t.content
      const p = await project(t)
      const design = await designs.create({
        projectId: p.id,
        name: 'Certificate',
        document: { a: [1, 'two', null], nested: { ok: true } },
      })
      expect(design.document).toEqual({ a: [1, 'two', null], nested: { ok: true } })
      expect((await designs.update(design.id, { name: 'Renamed' })).document).toEqual(
        design.document,
      )

      const first = await versions.save(design.id, { label: 'First' })
      expect(first).toMatchObject({ number: 1, reason: 'manual', label: 'First', pinned: false })
      await designs.update(design.id, { document: { v: 2 } })
      const restored = await versions.restore(first.id)
      expect(restored.document).toEqual(design.document)
      const list = await versions.list(design.id)
      expect(list.map((v) => `${v.number}:${v.reason}`)).toEqual(['2:restore', '1:manual'])
      expect((await versions.get(list[0]!.id))?.document).toEqual({ v: 2 })
      expect(await versions.rename(first.id, 'Kept')).toMatchObject({ label: 'Kept' })
      await versions.delete(list[0]!.id)
      expect((await versions.list(design.id)).map((v) => v.number)).toEqual([1])
      expect(await designs.list(p.id)).toHaveLength(1)
      await designs.delete(design.id)
      expect(await designs.get(design.id)).toBeNull()
    })

    it('keeps the newest 20 versions', async () => {
      const t = await target()
      const p = await project(t)
      const design = await t.content.designs.create({ projectId: p.id, name: 'D', document: {} })
      for (let i = 0; i < 22; i++) await t.content.designVersions.save(design.id)
      const list = await t.content.designVersions.list(design.id)
      expect(list).toHaveLength(20)
      expect(list.at(-1)?.number).toBe(3)
    })

    it('stores asset bytes once and reads them back', async () => {
      const t = await target()
      const { assets } = t.content
      const one = await assets.create({
        workspaceId: t.workspaceId,
        kind: 'image',
        name: 'Logo',
        mime: 'image/PNG',
        bytes: png(1),
      })
      const two = await assets.create({
        workspaceId: t.workspaceId,
        kind: 'template',
        name: 'Same bytes',
        mime: 'image/png',
        bytes: png(1),
      })
      expect(one).toMatchObject({ mime: 'image/png', size: 7, kind: 'image' })
      expect(two.sha256).toBe(one.sha256)
      expect(await assets.bytes(two.id)).toEqual(png(1))
      expect((await assets.list(t.workspaceId, { kind: 'image' })).map((a) => a.id)).toEqual([
        one.id,
      ])
      expect(await assets.rename(one.id, 'Brand')).toMatchObject({ name: 'Brand' })
      await assets.delete(one.id)
      expect(await assets.get(one.id)).toBeNull()
      expect(await assets.bytes(two.id)).toEqual(png(1))
      await expect(assets.bytes(one.id)).rejects.toMatchObject({ code: 'not-found' })
    })

    it('keeps recipient lists, rows and counts', async () => {
      const t = await target()
      const { recipients } = t.content
      const p = await project(t)
      const list = await recipients.createList({
        projectId: p.id,
        name: 'Guests',
        columns: ['Name', 'Email'],
        rows: [{ Name: 'Ada' }, { Name: 'Bo' }, { Name: 'Cy' }],
        fieldMap: { Name: 'name', Email: null },
        source: { kind: 'csv', name: 'guests.csv' },
      })
      expect(list).toMatchObject({
        rowCount: 3,
        photoCount: 0,
        fieldMap: { Name: 'name', Email: null },
        source: { kind: 'csv', name: 'guests.csv' },
        purgedAt: null,
      })
      const page = await recipients.rows(list.id, { offset: 1, limit: 1 })
      expect(page.map((r) => r.values['Name'])).toEqual(['Bo'])
      expect(page[0]).toMatchObject({ listId: list.id, position: 1 })

      const appended = await recipients.appendRows(list.id, [{ Name: 'Di' }])
      expect(appended.rowCount).toBe(4)
      const rows = await recipients.rows(list.id)
      expect(rows.map((r) => `${r.position}:${r.values['Name']}`)).toEqual([
        '0:Ada',
        '1:Bo',
        '2:Cy',
        '3:Di',
      ])
      expect(await recipients.updateRow(rows[0]!.id, { Name: 'Ada L.' })).toMatchObject({
        values: { Name: 'Ada L.' },
      })
      await recipients.deleteRows([rows[1]!.id, rows[2]!.id])
      expect((await recipients.getList(list.id))?.rowCount).toBe(2)

      const replaced = await recipients.replaceRows(list.id, [{ Name: 'Zed' }])
      expect(replaced.rowCount).toBe(1)
      expect((await recipients.rows(list.id)).map((r) => r.values['Name'])).toEqual(['Zed'])
      await expect(
        recipients.replaceRows(list.id, [{ Name: 1 as unknown as string }]),
      ).rejects.toMatchObject({ code: 'invalid' })

      const updated = await recipients.updateList(list.id, {
        name: 'Renamed',
        fieldMap: { Name: 'full' },
        source: null,
      })
      expect(updated).toMatchObject({ name: 'Renamed', fieldMap: { Name: 'full' }, source: null })
      expect((await recipients.lists(p.id)).map((l) => l.id)).toEqual([list.id])
      await recipients.deleteList(list.id)
      expect(await recipients.getList(list.id)).toBeNull()
    })

    it('adds, replaces, finds and deletes photos', async () => {
      const t = await target()
      const { recipients } = t.content
      const p = await project(t)
      const list = await recipients.createList({ projectId: p.id, name: 'L', columns: ['Photo'] })
      const [ada, bo] = await recipients.putPhotos(list.id, [
        { fileName: 'dir/Ada.PNG', mime: 'image/png', bytes: png(10), width: 3, height: 4 },
        { fileName: 'bo.png', mime: 'image/png', bytes: png(20), width: 1, height: 1 },
      ])
      expect(ada).toMatchObject({ fileKey: 'ada.png', fileName: 'dir/Ada.PNG', width: 3 })
      expect((await recipients.getList(list.id))?.photoCount).toBe(2)

      const [again] = await recipients.putPhotos(list.id, [
        { fileName: 'ADA.png', mime: 'image/png', bytes: png(30), width: 5, height: 5 },
      ])
      expect(again).toMatchObject({ id: ada!.id, fileName: 'ADA.png', width: 5 })
      expect(await recipients.photoBytes(ada!.id)).toEqual(png(30))
      expect((await recipients.photos(list.id)).map((ph) => ph.fileKey)).toEqual([
        'ada.png',
        'bo.png',
      ])
      const found = await recipients.photosByKeys(list.id, ['C:\\x\\Bo.png', 'none.png'])
      expect(found.map((ph) => ph?.id ?? null)).toEqual([bo!.id, null])

      await recipients.deletePhotos([bo!.id])
      expect((await recipients.getList(list.id))?.photoCount).toBe(1)
      await expect(recipients.photoBytes(bo!.id)).rejects.toMatchObject({ code: 'not-found' })
    })

    it('issues batches with a design version, rows and kept photos', async () => {
      const t = await target()
      const { batches, recipients, designs, designVersions } = t.content
      const p = await project(t)
      const design = await designs.create({ projectId: p.id, name: 'D', document: { v: 1 } })
      const list = await recipients.createList({
        projectId: p.id,
        name: 'L',
        columns: ['Name'],
        rows: [{ Name: 'Ada' }],
      })
      const [photo] = await recipients.putPhotos(list.id, [
        { fileName: 'ada.png', mime: 'image/png', bytes: png(40), width: 1, height: 1 },
      ])

      const batch = await batches.create({
        projectId: p.id,
        kind: 'plain',
        status: 'issuing',
        designId: design.id,
        recipientListId: list.id,
        rows: [{ values: { Name: 'Ada' }, record: Uint8Array.of(1, 2, 255) }],
        photoIds: [photo!.id],
        options: { dpi: 300 },
      })
      expect(batch).toMatchObject({ status: 'issuing', rowCount: 1, options: { dpi: 300 } })
      const [version] = await designVersions.list(design.id)
      expect(version).toMatchObject({ id: batch.designVersionId, reason: 'issue', pinned: true })

      const second = await batches.create({ projectId: p.id, kind: 'sample', designId: design.id })
      expect(second.designVersionId).toBe(batch.designVersionId)
      expect((await batches.list(p.id)).map((b) => b.id)).toEqual([second.id, batch.id])
      await expect(designVersions.delete(version!.id)).rejects.toMatchObject({ code: 'conflict' })

      const more = await batches.addRows(batch.id, [{ values: { Name: 'Bo' } }])
      expect(more.rowCount).toBe(2)
      const rows = await batches.rows(batch.id)
      expect(rows.map((r) => [r.position, r.values['Name'], r.record, r.signature])).toEqual([
        [0, 'Ada', Uint8Array.of(1, 2, 255), null],
        [1, 'Bo', null, null],
      ])
      expect((await batches.rows(batch.id, { offset: 1 })).map((r) => r.position)).toEqual([1])
      expect(await batches.setStatus(batch.id, 'issued')).toMatchObject({ status: 'issued' })

      await recipients.putPhotos(list.id, [
        { fileName: 'ada.png', mime: 'image/png', bytes: png(50), width: 1, height: 1 },
      ])
      await recipients.deleteList(list.id)
      expect((await batches.photos(batch.id)).map((ph) => ph.fileKey)).toEqual(['ada.png'])
      expect(await batches.photoBytes(batch.id, 'ada.png')).toEqual(png(40))

      await batches.delete(batch.id)
      expect(await batches.get(batch.id)).toBeNull()
      await expect(batches.photoBytes(batch.id, 'ada.png')).rejects.toMatchObject({
        code: 'not-found',
      })
    })

    it('keeps workspace settings', async () => {
      const t = await target()
      const { settings } = t.content
      await settings.set('theme', { dark: true }, t.workspaceId)
      await settings.set('a.b', 1, t.workspaceId)
      expect(await settings.get('theme', t.workspaceId)).toEqual({ dark: true })
      expect((await settings.list(t.workspaceId)).map((s) => s.key)).toEqual(['a.b', 'theme'])
      await settings.delete('theme', t.workspaceId)
      expect(await settings.get('theme', t.workspaceId)).toBeNull()
      await expect(settings.set('bad key!', 1, t.workspaceId)).rejects.toMatchObject({
        code: 'invalid',
      })
    })
  })
}
