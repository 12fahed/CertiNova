import { createSeedSigner, parseVerifyUrl, verifySignedRecord } from '@certinova/record'
import { extractFromPdf } from '@certinova/record/pdf'
import { extractFromPng } from '@certinova/record/png'
import { unzipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAssetStore } from '@/lib/render/asset-store.ts'
import { createPhotoResolver } from '@/lib/recipients/photo-source.ts'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { createAppAssetSource, listPhotoIds, loadBatchPhotos } from './app-sources.ts'
import { startGenerate, validateJob, type GenerateDeps, type GenerateResult } from './generate.ts'
import type { GenerateJob, GenerateRow } from './job.ts'
import type { RowOutcome } from './outcome.ts'
import type { KeyProvider } from './records.ts'
import { numberedName } from './file-names.ts'
import { createFolderSink, createMemorySink, type FolderFiles } from './sinks.ts'
import { memoryAssets, testDesign, testPng, testPool, testRows } from './testing.ts'
import { outputTarget } from './writers.ts'

const ORIGIN = 'https://verify.example'
const signer = createSeedSigner(new Uint8Array(32).fill(3))
const keys: KeyProvider = { signer: async () => signer }

function job(patch: Partial<GenerateJob> = {}): GenerateJob {
  return {
    kind: 'verifiable',
    design: testDesign(),
    rows: testRows(5),
    format: { type: 'pdf-zip' },
    projectTitle: 'Spring Hackathon',
    issueDate: new Date(Date.UTC(2027, 2, 28)),
    ...patch,
  }
}

async function run(
  generateJob: GenerateJob,
  patch: { [K in keyof GenerateDeps]?: GenerateDeps[K] | undefined } = {},
): Promise<GenerateResult & { bytes: Uint8Array }> {
  const target = outputTarget(
    generateJob.format,
    generateJob.projectTitle,
    (generateJob.rows as GenerateRow[]).length,
  )
  const result = await startGenerate(generateJob, {
    assets: memoryAssets(),
    sink: createMemorySink(target),
    pool: testPool(2),
    keys,
    verifyOrigin: ORIGIN,
    ...patch,
  } as GenerateDeps).result
  const output = result.output
  const bytes =
    output?.kind === 'memory' ? new Uint8Array(await output.blob.arrayBuffer()) : new Uint8Array()
  return { ...result, bytes }
}

const stored = (rows: readonly RowOutcome[], source: GenerateRow[]): GenerateRow[] =>
  source.map((row, i) => ({
    ...row,
    stored: { record: rows[i]!.record!.cbor, signature: rows[i]!.record!.signature },
  }))

describe('generate', () => {
  it('issues verifiable PDFs in a ZIP, in row order, each with its signed record', async () => {
    const usage = { generate: vi.fn() }
    const seen: number[] = []
    const result = await run(job(), {
      usage,
      onRows: (rows) => seen.push(...rows.map((row) => row.index)),
    })
    expect(result.status).toBe('done')
    expect(result.issued).toBe(5)
    expect(seen).toEqual([0, 1, 2, 3, 4])
    const entries = unzipSync(result.bytes)
    expect(Object.keys(entries)).toEqual(result.rows.map((row) => row.fileName))
    expect(result.rows[0]!.fileName).toBe('Person 1 - Spring Hackathon.pdf')
    for (const row of result.rows) {
      const url = extractFromPdf(entries[row.fileName]!)
      expect(url).toEqual({ ok: true, value: row.record!.url })
      const payload = parseVerifyUrl(row.record!.url)
      if (!payload.ok) throw new Error(payload.message)
      const verified = verifySignedRecord(
        payload.value.cbor,
        payload.value.signature,
        signer.publicKey,
      )
      expect(verified.ok && verified.value.recipient).toEqual({ kind: 'name', name: row.name })
    }
    expect(usage.generate).toHaveBeenCalledExactlyOnceWith({
      kind: 'verifiable',
      count: 5,
      format: 'pdf-zip',
    })
  })

  it('draws plain certificates without a record, leaving out the verify QR', async () => {
    const usage = { generate: vi.fn() }
    const result = await run(job({ kind: 'plain', rows: testRows(2) }), { keys: undefined, usage })
    expect(result.status).toBe('done')
    expect(result.rows.every((row) => row.record === undefined)).toBe(true)
    for (const bytes of Object.values(unzipSync(result.bytes))) {
      expect(extractFromPdf(bytes)).toMatchObject({ ok: false, code: 'embed_not_found' })
    }
    expect(usage.generate).toHaveBeenCalledWith({ kind: 'plain', count: 2, format: 'pdf-zip' })
  })

  it('test exports carry a signed SAMPLE record and are not counted', async () => {
    const usage = { generate: vi.fn() }
    const result = await run(job({ kind: 'sample', rows: testRows(2) }), { keys: undefined, usage })
    expect(result.rows.map((row) => row.record!.record.sample)).toEqual([true, true])
    const [first] = Object.values(unzipSync(result.bytes))
    expect(extractFromPdf(first!)).toEqual({ ok: true, value: result.rows[0]!.record!.url })
    expect(usage.generate).not.toHaveBeenCalled()
  })

  it('downloads again with the same signatures and the same bytes', async () => {
    const rows = testRows(4)
    for (const format of [{ type: 'pdf-zip' }, { type: 'png-zip', scale: 2 }] as const) {
      const first = await run(job({ rows, format }))
      const again = await run(job({ rows: stored(first.rows, rows), format }), {
        keys: { signer: async () => createSeedSigner(new Uint8Array(32).fill(8)) },
      })
      expect(again.rows.map((row) => row.record!.url)).toEqual(
        first.rows.map((row) => row.record!.url),
      )
      const a = unzipSync(first.bytes)
      const b = unzipSync(again.bytes)
      expect(Object.keys(b)).toEqual(Object.keys(a))
      for (const name of Object.keys(a)) expect(b[name]).toEqual(a[name])
      expect(again.bytes).toEqual(first.bytes)
      if (format.type === 'png-zip') {
        const png = a[first.rows[0]!.fileName]!
        expect(extractFromPng(png)).toEqual({ ok: true, value: first.rows[0]!.record!.url })
      }
    }
  })

  it('collects failed rows and goes on', async () => {
    const design = testDesign({ photo: true })
    const rows = testRows(5, (i) => ({ photo: i === 3 ? 'missing.png' : 'ok.png' }))
    rows[1] = { ...rows[1]!, values: { ...rows[1]!.values, name: '' } }
    const assets = memoryAssets(
      { 'photo:ok': { bytes: testPng(), mime: 'image/png' } },
      { 'ok.png': { asset: 'photo:ok', width: 8, height: 8 } },
    )
    const result = await run(job({ design, rows }), { assets })
    expect(result.status).toBe('done')
    expect(result.rows.map((row) => [row.number, row.status, row.failure?.code])).toEqual([
      [1, 'ok', undefined],
      [2, 'failed', 'name_missing'],
      [3, 'ok', undefined],
      [4, 'failed', 'photo_missing'],
      [5, 'ok', undefined],
    ])
    expect(result.failures).toHaveLength(2)
    expect(result.rows[0]!.photos).toEqual(['photo:ok'])
    expect(Object.keys(unzipSync(result.bytes))).toHaveLength(3)
  })

  it('splits a combined PDF every 500 pages into a ZIP of parts', async () => {
    const design = testDesign({ verifyQr: false })
    const result = await run(
      job({ kind: 'plain', design, rows: testRows(1001), format: { type: 'pdf-combined' } }),
      {
        keys: undefined,
        pool: testPool(3),
      },
    )
    expect(result.status).toBe('done')
    const parts = unzipSync(result.bytes)
    const names = [1, 2, 3].map((n) => `Spring Hackathon - part ${n} of 3.pdf`)
    expect(Object.keys(parts)).toEqual(names)
    const counts = await Promise.all(
      names.map(async (name) => (await PDFDocument.load(parts[name]!)).getPageCount()),
    )
    expect(counts).toEqual([500, 500, 1])
    expect(result.rows[0]).toMatchObject({ fileName: names[0], page: 1 })
    expect(result.rows[999]).toMatchObject({ fileName: names[1], page: 500 })
    expect(result.rows[1000]).toMatchObject({ fileName: names[2], page: 1 })
  }, 60_000)

  it('writes a short combined PDF as one file without an embedded record', async () => {
    const result = await run(job({ rows: testRows(3), format: { type: 'pdf-combined' } }))
    expect(result.output?.name).toBe('Spring Hackathon.pdf')
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(3)
    expect(extractFromPdf(result.bytes)).toMatchObject({ ok: false, code: 'embed_not_found' })
    expect(result.rows.map((row) => row.page)).toEqual([1, 2, 3])
    expect(result.rows.every((row) => row.record)).toBe(true)
  })

  it('refuses jobs it cannot run', async () => {
    expect(validateJob(job({ rows: [] }))?.code).toBe('no_rows')
    expect(validateJob(job(), {})?.code).toBe('signer_missing')
    expect(validateJob(job({ projectTitle: ' ' }), { keys })?.code).toBe('project_title_missing')
    expect(validateJob(job({ kind: 'plain' }))).toBeNull()
    const noName = { ...testDesign(), fields: [{ key: 'course', label: 'Course' }] }
    expect(validateJob(job({ kind: 'sample', design: noName }))?.code).toBe('name_field_missing')
    expect(validateJob(job(), { keys, verifyOrigin: 'https://x.example/path' })?.code).toBe(
      'invalid_origin',
    )
    expect(validateJob(job({ expiryDate: new Date(Date.UTC(2027, 0, 1)) }), { keys })?.code).toBe(
      'expiry_before_issue',
    )
    const result = await run(job(), { keys: undefined })
    expect(result).toMatchObject({ status: 'failed', error: { code: 'signer_missing' } })
  })
})

/** A folder in memory that refuses taken names, as the desktop app's folder does. */
function memoryFolder(existing: string[] = []) {
  const files = new Map<string, Uint8Array>(existing.map((name) => [name, new Uint8Array(1)]))
  const created: string[] = []
  let state: 'open' | 'finished' | 'aborted' = 'open'
  const folder: FolderFiles = {
    name: '/home/x/Certificates',
    async create(name, bytes) {
      if (files.has(name)) return false
      files.set(name, bytes)
      created.push(name)
      return true
    },
    async finish() {
      state = 'finished'
    },
    async abort() {
      state = 'aborted'
      for (const name of created) files.delete(name)
    },
  }
  return { folder, files, state: () => state }
}

describe('folder output', () => {
  it('writes one file per row and numbers names already in the folder', async () => {
    const { folder, files, state } = memoryFolder(['Person 2 - Spring Hackathon.pdf'])
    const result = await run(job({ kind: 'plain', format: { type: 'pdf-zip', folder: true } }), {
      sink: createFolderSink(folder),
    })
    expect(result.status).toBe('done')
    expect(result.output).toEqual({
      kind: 'folder',
      name: '/home/x/Certificates',
      files: 5,
      renamed: 1,
    })
    expect(state()).toBe('finished')
    expect(result.rows.map((row) => row.fileName)).toEqual([
      'Person 1 - Spring Hackathon.pdf',
      'Person 2 - Spring Hackathon (2).pdf',
      'Person 3 - Spring Hackathon.pdf',
      'Person 4 - Spring Hackathon.pdf',
      'Person 5 - Spring Hackathon.pdf',
    ])
    expect(files.get('Person 2 - Spring Hackathon.pdf')).toEqual(new Uint8Array(1))
    for (const row of result.rows) {
      expect((await PDFDocument.load(files.get(row.fileName)!)).getPageCount()).toBe(1)
    }
  })

  it('removes the files it wrote when the run is cancelled', async () => {
    const { folder, files, state } = memoryFolder(['keep.pdf'])
    const control = startGenerate(job({ kind: 'plain', rows: testRows(20) }), {
      assets: memoryAssets(),
      sink: createFolderSink(folder),
      pool: testPool(1),
      chunkSize: 1,
      onRows: () => control.cancel(),
    })
    const result = await control.result
    expect(result.status).toBe('cancelled')
    expect(state()).toBe('aborted')
    expect([...files.keys()]).toEqual(['keep.pdf'])
  })

  it('refuses a combined PDF into a folder', async () => {
    const { folder } = memoryFolder()
    const result = await run(job({ format: { type: 'pdf-combined' } }), {
      sink: createFolderSink(folder),
    })
    expect(result.status).toBe('failed')
  })

  it('numbers names within the length limit', () => {
    expect(numberedName('Ana.pdf', 2)).toBe('Ana (2).pdf')
    expect(numberedName('a.b.png', 12)).toBe('a.b (12).png')
    const long = numberedName(`${'x'.repeat(146)}.pdf`, 3)
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(150)
    expect(long.endsWith(' (3).pdf')).toBe(true)
  })
})

describe('batch photos', () => {
  let db: TestDatabase
  afterEach(() => db?.close())

  it('draws again from the batch photos after the list photo is deleted', async () => {
    db = await openTestDatabase()
    const { data } = db
    const workspace = await data.workspaces.create({ name: 'W' })
    const project = await data.projects.create({ workspaceId: workspace.id, name: 'P' })
    const list = await data.recipients.createList({
      projectId: project.id,
      name: 'People',
      columns: ['name', 'photo'],
    })
    await data.recipients.putPhotos(list.id, [
      { fileName: 'Ada.png', mime: 'image/png', bytes: testPng(1), width: 8, height: 8 },
    ])
    const store = createAssetStore(data, () => workspace.id)
    const imageSize = async () => undefined
    const design = testDesign({ photo: true })
    const rows: GenerateRow[] = [
      { number: 1, values: { name: 'Ada', course: 'Math', photo: 'ada' } },
    ]
    const photos = createPhotoResolver(await data.recipients.photos(list.id))
    const first = await run(job({ design, rows }), {
      assets: createAppAssetSource({ store, imageSize, photos }),
    })
    expect(first.rows[0]!.status).toBe('ok')

    const batch = await data.batches.create({
      projectId: project.id,
      kind: 'verifiable',
      recipientListId: list.id,
      rows: first.rows.map((row) => ({
        values: rows[row.index]!.values,
        record: row.record!.cbor,
        signature: row.record!.signature,
      })),
      photoIds: listPhotoIds(first.rows),
    })
    await data.recipients.deletePhotos((await data.recipients.photos(list.id)).map((p) => p.id))

    const fromList = await run(job({ design, rows: stored(first.rows, rows) }), {
      assets: createAppAssetSource({
        store,
        imageSize,
        photos: createPhotoResolver(await data.recipients.photos(list.id)),
      }),
    })
    expect(fromList.rows[0]!.failure?.code).toBe('photo_missing')

    const again = await run(job({ design, rows: stored(first.rows, rows) }), {
      assets: createAppAssetSource({
        store,
        imageSize,
        photos: await loadBatchPhotos(data.batches, batch.id),
      }),
    })
    expect(again.rows[0]!.status).toBe('ok')
    expect(again.rows[0]!.photos[0]).toMatch(/^batch-photo:/)
    expect(again.bytes).toEqual(first.bytes)
  })
})
