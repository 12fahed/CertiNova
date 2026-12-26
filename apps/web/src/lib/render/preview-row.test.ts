/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { createNodeFontSource } from '@certinova/fonts/node'
import { qrMatrix, SAMPLE_VERIFY_URL, type QrElement } from '@certinova/render'
import { createPhotoResolver } from '@/lib/recipients/photo-source.ts'
import { openTestDatabase } from '@/test/database.ts'
import { design, NAME, photo, qr, text } from '@/test/docs.ts'
import { createAssetStore } from './asset-store.ts'
import { createRenderService } from './render-service.ts'

describe('previewing a recipient row', () => {
  it('draws the row values and keeps the verify QR on the sample URL', async () => {
    const service = createRenderService({
      assets: { read: async () => undefined, put: async () => never(), list: async () => [] },
      fonts: createNodeFontSource(),
    })
    const doc = design([text('name', { runs: [{ field: 'name' }] }), verifyQr()])
    const result = await service.layout(doc, { row: { [NAME.key]: 'Priya Sharma' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const ops = result.value.scene.ops
    const name = ops.find((op) => op.id === 'name')
    expect(name?.kind === 'text' && name.runs.map((r) => r.text).join('')).toBe('Priya Sharma')
    const code = ops.find((op) => op.id === 'verify')
    expect(code?.kind === 'qr' && code.matrix).toEqual(qrMatrix(SAMPLE_VERIFY_URL))
    await service.dispose()
  })
})

describe('previewing a row photo', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

  it('lays out the row photo and reads its bytes by asset key', async () => {
    const db = await openTestDatabase()
    const workspace = await db.data.workspaces.create({ name: 'W' })
    const project = await db.data.projects.create({ workspaceId: workspace.id, name: 'P' })
    const list = await db.data.recipients.createList({
      projectId: project.id,
      name: 'L',
      columns: ['Name', 'Photo'],
    })
    await db.data.recipients.putPhotos(list.id, [
      { fileName: 'Asha.png', mime: 'image/png', bytes: PNG, width: 300, height: 400 },
    ])
    const photos = createPhotoResolver(await db.data.recipients.photos(list.id))
    const assets = createAssetStore(db.data, () => workspace.id)
    const service = createRenderService({ assets, fonts: createNodeFontSource() })
    const doc = design(
      [photo('pic', 'photo', { width: 90, height: 120 })],
      [NAME, { key: 'photo', label: 'Photo' }],
    )

    const found = await service.layout(doc, { row: { name: 'Asha', photo: 'asha' }, photos })
    const missing = await service.layout(doc, { row: { name: 'Ravi', photo: 'ravi.png' }, photos })
    const sample = await service.layout(doc, { row: { name: 'Asha', photo: 'asha' } })
    if (!found.ok || !missing.ok || !sample.ok) throw new Error('layout failed')
    const op = found.value.scene.ops.find((o) => o.id === 'pic')
    expect(op?.kind === 'image' && op.asset).toMatch(/^photo:/)
    expect(found.value.report.missingPhotos).toEqual([])
    expect(missing.value.report.missingPhotos).toHaveLength(1)
    expect(sample.value.report.missingPhotos).toHaveLength(1)
    const key = op?.kind === 'image' ? op.asset : ''
    expect(await assets.read(key)).toEqual({ bytes: PNG, mime: 'image/png' })
    await service.dispose()
    await db.close()
  })
})

function verifyQr(): QrElement {
  const { runs: _runs, ...rest } = qr('verify', { width: 120, height: 120 })
  return { ...rest, kind: 'verify' }
}

function never(): never {
  throw new Error('not used')
}
