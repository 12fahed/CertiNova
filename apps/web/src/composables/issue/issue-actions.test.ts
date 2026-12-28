import { DirectoryError, type PublishedDesign } from '@certinova/directory-client'
import {
  computeDesignHash,
  createSeedSigner,
  decodeRecord,
  matchesName,
  parseVerifyUrl,
} from '@certinova/record'
import { extractFromPdf } from '@certinova/record/pdf'
import { readSnapshot } from '@certinova/render/snapshot'
import { unzipSync } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createMemorySink,
  type GenerateController,
  type GenerateResult,
  type OutputTarget,
} from '@/lib/generate/index.ts'
import { memoryAssets, testDesign, testPool, testRows } from '@/lib/generate/testing.ts'
import { batchOptions } from '@/lib/issue/options.ts'
import { toHex } from '@/lib/signing/hex.ts'
import { publishDesign } from '@/lib/signing/publish.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import {
  createIssueActions,
  FONTS_NOT_CONFIRMED,
  IssueProblem,
  type IssueActionsDeps,
  type IssueRequest,
} from './issue-actions.ts'
import { createGenerateRun } from './useGenerateRun.ts'
import { defaultIssueEnv, type IssueEnv } from './useIssueEnv.ts'
import type { IssuerKey } from './useIssuerKey.ts'

const ORIGIN = 'https://verify.example'
const NOW = new Date(2027, 2, 28, 10)

let db: TestDatabase | null = null
afterEach(async () => {
  await db?.close()
  db = null
})

async function setup(env: Partial<IssueEnv> = {}, extra: Pick<IssueActionsDeps, 'publish'> = {}) {
  db = await openTestDatabase()
  const { data } = db
  const workspace = await data.workspaces.create({ name: 'W' })
  const project = await data.projects.create({ workspaceId: workspace.id, name: 'Hackathon' })
  const design = await data.designs.create({
    projectId: project.id,
    name: 'Main',
    document: toStored(testDesign()),
  })
  const list = await data.recipients.createList({
    projectId: project.id,
    name: 'People',
    columns: ['Name', 'Course'],
  })
  const downloads: { blob: Blob; name: string }[] = []
  const fullEnv: IssueEnv = {
    ...defaultIssueEnv,
    pool: testPool(2),
    chooseSink: async (target: OutputTarget) => createMemorySink(target),
    sinkKind: () => 'memory',
    download: (blob, name) => downloads.push({ blob, name }),
    usage: { generate: vi.fn() },
    verifyOrigin: ORIGIN,
    now: () => NOW,
    ...env,
  }
  const run = createGenerateRun(fullEnv)
  const actions = createIssueActions({
    data,
    env: fullEnv,
    run,
    assets: () => memoryAssets(),
    ...extra,
  })
  const request = (patch: Partial<IssueRequest> = {}): IssueRequest => ({
    projectId: project.id,
    projectTitle: 'Hackathon',
    designId: design.id,
    design: testDesign(),
    listId: list.id,
    rows: testRows(5).map((row) => ({ ...row, email: `p${row.number}@example.com` })),
    photos: () => undefined,
    format: { type: 'pdf-zip' },
    fileNamePattern: '{name} - {project}',
    expiryDate: null,
    key: null,
    showImage: false,
    ...patch,
  })
  return { data, actions, run, request, downloads, env: fullEnv, project, workspace }
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())
const signer = createSeedSigner(new Uint8Array(32).fill(7))
const issuer: IssuerKey = {
  provider: { signer: async () => signer },
  keyId: null,
  signedBy: { name: 'Meera Kapoor' },
}

describe('issue actions', () => {
  it('issues a plain batch: stores the rows and options, saves the ZIP, reports usage', async () => {
    const { data, actions, run, request, downloads, env, project } = await setup()
    await actions.issue(request())
    expect(run.end.value?.result.status).toBe('done')

    const [batch] = await data.batches.list(project.id)
    expect(batch).toMatchObject({ kind: 'plain', status: 'issued', rowCount: 5 })
    expect(batch!.designVersionId).not.toBeNull()
    const rows = await data.batches.rows(batch!.id)
    expect(rows[0]!.values).toMatchObject({
      name: 'Person 1',
      '@file': 'Person 1 - Hackathon.pdf',
      '@email': 'p1@example.com',
    })
    expect(batchOptions(batch!)).toEqual({
      projectTitle: 'Hackathon',
      fileNamePattern: '{name} - {project}',
      issueDate: Date.UTC(2027, 2, 28),
      expiryDate: null,
      hideNames: false,
    })
    expect(downloads).toHaveLength(1)
    expect(Object.keys(unzipSync(await bytesOf(downloads[0]!.blob)))).toHaveLength(5)
    expect(env.usage.generate).toHaveBeenCalledWith({ kind: 'plain', count: 5, format: 'pdf-zip' })
  })

  it('runs a test export on three rows without a batch or usage', async () => {
    const { data, actions, request, downloads, env, project } = await setup()
    await actions.testExport(request())
    expect(await data.batches.list(project.id)).toEqual([])
    expect(downloads.map((d) => d.name)).toEqual(['Test export - Hackathon.zip'])
    const files = unzipSync(await bytesOf(downloads[0]!.blob))
    expect(Object.keys(files)).toHaveLength(3)
    expect(extractFromPdf(Object.values(files)[0]!)).toMatchObject({ ok: true })
    expect(env.usage.generate).not.toHaveBeenCalled()
  })

  it('refuses before the save dialog when the end date is before the issue date', async () => {
    const chooseSink = vi.fn()
    const { actions, request } = await setup({ chooseSink })
    await expect(
      actions.issue(request({ expiryDate: new Date(Date.UTC(2027, 0, 1)) })),
    ).rejects.toThrow(new IssueProblem('The end date is before today.'))
    expect(chooseSink).not.toHaveBeenCalled()
  })

  it('issues verifiable batches with the key and downloads them again with the same signatures', async () => {
    const { data, actions, run, request, downloads, project } = await setup()
    await actions.issue(request({ key: issuer, showImage: false }))
    const [batch] = await data.batches.list(project.id)
    expect(batch).toMatchObject({ kind: 'verifiable', status: 'issued' })
    const rows = await data.batches.rows(batch!.id)
    expect(rows.every((row) => row.record && row.signature)).toBe(true)

    await actions.downloadAgain(batch!, { type: 'pdf-zip' }, 'Hackathon')
    expect(run.end.value?.result.status).toBe('done')
    const [first, again] = await Promise.all(downloads.map((d) => bytesOf(d.blob)))
    expect(again).toEqual(first)

    await actions.batchCsv(batch!)
    const csvBytes = await bytesOf(downloads[2]!.blob)
    expect([...csvBytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    const csv = new TextDecoder().decode(csvBytes)
    expect(csv.split('\r\n')[0]).toBe('Name,Email,File name,Verify link,Short ID')
    expect(csv).toContain(`${ORIGIN}/`)
  })

  it('hides names in verifiable records and downloads them again byte for byte', async () => {
    const { data, actions, request, downloads, project } = await setup()
    await actions.issue(request({ key: issuer, showImage: false, hideNames: true }))
    const [batch] = await data.batches.list(project.id)
    expect(batchOptions(batch!)?.hideNames).toBe(true)
    const rows = await data.batches.rows(batch!.id)
    const records = rows.map((row) => decodeRecord(row.record!))
    for (const [i, decoded] of records.entries()) {
      if (!decoded.ok) throw new Error(decoded.message)
      expect(decoded.value.recipient.kind).toBe('hashed')
      expect(matchesName(decoded.value, `Person ${i + 1}`)).toBe(true)
      expect(matchesName(decoded.value, 'Someone Else')).toBe(false)
      const text = new TextDecoder().decode(rows[i]!.record!)
      expect(text).not.toContain(`Person ${i + 1}`)
    }
    // Each row gets its own salt.
    const salts = records.map((r) =>
      r.ok && r.value.recipient.kind === 'hashed' ? toHex(r.value.recipient.salt) : '',
    )
    expect(new Set(salts).size).toBe(rows.length)

    await actions.downloadAgain(batch!, { type: 'pdf-zip' }, 'Hackathon')
    const [first, again] = await Promise.all(downloads.map((d) => bytesOf(d.blob)))
    expect(again).toEqual(first)
    const files = unzipSync(again!)
    const embedded = extractFromPdf(files['Person 1 - Hackathon.pdf']!)
    if (!embedded.ok) throw new Error('no record in the PDF')
    const parsed = parseVerifyUrl(embedded.value)
    if (!parsed.ok) throw new Error(parsed.message)
    expect(parsed.value.cbor).toEqual(rows[0]!.record)
  })

  it('keeps names in plain batches even when hiding is asked', async () => {
    const { data, actions, request, project } = await setup()
    await actions.issue(request({ hideNames: true }))
    const [batch] = await data.batches.list(project.id)
    expect(batch!.kind).toBe('plain')
    expect(batchOptions(batch!)?.hideNames).toBe(false)
  })

  it('downloads a plain batch again after the list is gone, in another format', async () => {
    const { data, actions, request, downloads, project } = await setup()
    await actions.issue(request())
    const [batch] = await data.batches.list(project.id)
    await data.recipients.deleteList(batch!.recipientListId!)
    await actions.downloadAgain(batch!, { type: 'pdf-combined' }, 'Hackathon')
    expect(downloads.at(-1)!.name).toBe('Hackathon.pdf')
  })

  it('will not draw purged batches or batches whose design is gone', async () => {
    const { data, actions, request, project } = await setup()
    await actions.issue(request())
    const [batch] = await data.batches.list(project.id)
    await expect(
      actions.downloadAgain({ ...batch!, purgedAt: 1 }, { type: 'pdf-zip' }, 'Hackathon'),
    ).rejects.toThrow('The rows of this batch were removed.')
    await data.designs.delete(batch!.designId!)
    const fresh = (await data.batches.get(batch!.id))!
    await expect(actions.downloadAgain(fresh, { type: 'pdf-zip' }, 'Hackathon')).rejects.toThrow(
      'The design this batch used was deleted',
    )
  })

  it('marks the batch cancelled when the run is cancelled', async () => {
    let finish: (result: GenerateResult) => void = () => undefined
    const start = vi.fn((): GenerateController => ({
      state: 'running',
      progress: () => ({
        state: 'running',
        done: 2,
        failed: 0,
        total: 5,
        ratePerSecond: 10,
        secondsLeft: 1,
        threads: 2,
      }),
      pause: vi.fn(),
      resume: vi.fn(),
      cancel: () =>
        finish({
          status: 'cancelled',
          rows: [],
          failures: [],
          issued: 0,
          output: null,
          elapsedMs: 5,
          threads: 2,
          fellBack: false,
        }),
      result: new Promise((resolve) => (finish = resolve)),
    }))
    const { data, actions, run, request, project, downloads } = await setup({ start })
    const issuing = actions.issue(request())
    await vi.waitFor(() => expect(run.running.value).toBe(true))
    expect((await data.batches.list(project.id))[0]!.status).toBe('issuing')
    await actions.cancel()
    await issuing
    expect((await data.batches.list(project.id))[0]!.status).toBe('cancelled')
    expect(run.end.value?.result.status).toBe('cancelled')
    expect(downloads).toEqual([])
  })

  it('keeps the options on the batch, not in settings', async () => {
    const { data, actions, request, project, workspace } = await setup()
    await actions.issue(request())
    const [batch] = await data.batches.list(project.id)
    expect(batch!.options).toMatchObject({ projectTitle: 'Hackathon' })
    expect(await data.settings.list(workspace.id)).toEqual([])
    await actions.deleteBatch(batch!)
    expect(await data.batches.list(project.id)).toEqual([])
  })
})

/** A directory that stores what it is sent and answers its hash, like the Worker. */
function fakeDesigns() {
  const stored = new Map<string, Uint8Array>()
  const publish = vi.fn(async (bytes: Uint8Array): Promise<PublishedDesign> => {
    const hash = toHex(computeDesignHash(bytes))
    stored.set(hash, bytes)
    return { hash, size: bytes.length, createdAt: NOW.toISOString(), createdBy: 'u' }
  })
  return { stored, publish }
}

describe('verify page image', () => {
  const ASSET_FONT = 'f'.repeat(64)

  it('publishes the drawn design and signs its hash into every record', async () => {
    const designs = fakeDesigns()
    const { data, actions, request, downloads, project } = await setup(
      {},
      {
        publish: ({ design, assets, fontsShared }) =>
          publishDesign({ design, fontsShared, read: (k) => assets.read(k), designs }),
      },
    )
    await actions.issue(request({ key: issuer, showImage: true }))
    expect(designs.publish).toHaveBeenCalledTimes(1)
    const [hash, bytes] = [...designs.stored][0]!
    const snapshot = await readSnapshot(bytes)
    expect(snapshot.ok && snapshot.value.design.fields.map((f) => f.key)).toEqual([
      'name',
      'course',
    ])

    const [batch] = await data.batches.list(project.id)
    const rows = await data.batches.rows(batch!.id)
    for (const row of rows) {
      const record = decodeRecord(row.record!)
      expect(record.ok && toHex(record.value.designHash!)).toBe(hash)
    }
    const files = unzipSync(await bytesOf(downloads[0]!.blob))
    const url = extractFromPdf(Object.values(files)[0]!)
    if (!url.ok) throw new Error(url.message)
    const parsed = parseVerifyUrl(url.value)
    const record = parsed.ok ? decodeRecord(parsed.value.cbor) : null
    expect(record?.ok && toHex(record.value.designHash!)).toBe(hash)
  })

  it('asks for the font tick before the save dialog when uploaded fonts are used', async () => {
    const chooseSink = vi.fn()
    const publish = vi.fn()
    const { actions, request } = await setup({ chooseSink }, { publish })
    const design = testDesign()
    const withFont = {
      ...design,
      elements: design.elements.map((element) =>
        element.type === 'text'
          ? {
              ...element,
              style: {
                ...element.style,
                font: { ...element.style.font, family: `asset:${ASSET_FONT}` },
              },
            }
          : element,
      ),
    }
    await expect(
      actions.issue(request({ key: issuer, showImage: true, design: withFont })),
    ).rejects.toThrow(new IssueProblem(FONTS_NOT_CONFIRMED))
    expect(chooseSink).not.toHaveBeenCalled()
    expect(publish).not.toHaveBeenCalled()
  })

  it('removes the batch and offers to issue without the image when publishing fails', async () => {
    for (const code of ['design_limit', 'design_too_large']) {
      const abort = vi.fn(async () => undefined)
      const { data, actions, request, project } = await setup(
        {
          chooseSink: async (target) => ({ ...createMemorySink(target), abort }),
        },
        {
          publish: ({ design, assets }) =>
            publishDesign({
              design,
              fontsShared: false,
              read: (k) => assets.read(k),
              designs: {
                publish: async () => {
                  throw new DirectoryError(409, code, code)
                },
              },
            }),
        },
      )
      const failure = await actions
        .issue(request({ key: issuer, showImage: true }))
        .catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(IssueProblem)
      expect((failure as IssueProblem).withoutImage).toBe(true)
      expect(abort).toHaveBeenCalled()
      expect(await data.batches.list(project.id)).toEqual([])
      await db?.close()
      db = null
    }
  })

  it('refuses a hash that does not match the bytes sent', async () => {
    const { actions, request } = await setup(
      {},
      {
        publish: ({ design, assets }) =>
          publishDesign({
            design,
            fontsShared: false,
            read: (k) => assets.read(k),
            designs: {
              publish: async () => ({
                hash: '0'.repeat(32),
                size: 1,
                createdAt: NOW.toISOString(),
                createdBy: 'u',
              }),
            },
          }),
      },
    )
    await expect(actions.issue(request({ key: issuer, showImage: true }))).rejects.toThrow(
      /different design/,
    )
  })

  it('stores the hex key ID on the batch', async () => {
    const { data, actions, request, project } = await setup()
    const create = data.batches.create.bind(data.batches)
    const seen: (string | null | undefined)[] = []
    // The device database keeps no directory keys, so record the ID and drop it here.
    data.batches.create = async (input) => {
      seen.push(input.keyId)
      return create({ ...input, keyId: null })
    }
    await actions.issue(request({ key: { ...issuer, keyId: 'ab'.repeat(8) }, showImage: false }))
    expect(seen).toEqual(['ab'.repeat(8)])
    expect((await data.batches.list(project.id))[0]).toMatchObject({ kind: 'verifiable' })
  })
})
