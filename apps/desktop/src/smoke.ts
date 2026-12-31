import { tauriConnection } from '@certinova/storage/tauri'
import type { Started } from '@/bootstrap.ts'
import {
  startGenerate,
  webPool,
  type GenerateRow,
  type OutputFormat,
} from '@/lib/generate/index.ts'
import { createAssetStore, type AssetStore } from '@/lib/render/asset-store.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { prepareFontBytes } from '@/lib/studio/fonts/font-file.ts'
import { bundledStarterSource } from '@/lib/studio/bundled-starters.ts'
import { systemFontSource } from './platform/fonts.ts'
import type { Invoke } from './platform/ipc.ts'
import { blobSaver, chooseFolder } from './platform/outputs.ts'

/**
 * Smoke builds only (`VITE_DESKTOP_SMOKE=true`, debug Rust build with `CERTINOVA_SMOKE_DIR`).
 * The first launch makes a project, design and list, exports 20 PDFs and 3 PNGs into the smoke
 * folder, imports an installed font and times a 50 MB blob; the second launch checks that they
 * are still there and exports 5 PDFs again into the same folder. Each writes `smoke-report-<n>.json` into the folder.
 */
const PROJECT = 'Smoke project'
const ROWS = 20

type Report = Record<string, unknown>

async function ready(started: Started) {
  for (let i = 0; i < 600; i++) {
    const state = started.database.state.value
    if (state.status === 'ready') return state.db
    if (state.status === 'unsupported') throw new Error(`Database: ${state.message}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('The database did not open')
}

async function timed<T>(report: Report, key: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now()
  const value = await work()
  report[key] = Math.round(performance.now() - start)
  return value
}

/** Raw SQL through the same connection: insert and read back one blob. */
async function blobRoundTrip(invoke: Invoke, report: Report, size: number): Promise<void> {
  const conn = tauriConnection(invoke)
  const blob = new Uint8Array(size)
  for (let i = 0; i < size; i += 4096) blob[i] = i % 251
  await conn.exec('CREATE TEMP TABLE IF NOT EXISTS smoke_blob (b BLOB)')
  await timed(report, 'sqlInsertMs', () =>
    Promise.resolve(conn.run('INSERT INTO smoke_blob VALUES (?)', [blob])),
  )
  const rows = await timed(report, 'sqlSelectMs', () =>
    Promise.resolve(conn.all('SELECT b FROM smoke_blob', [])),
  )
  const back = rows[0]?.['b'] as Uint8Array
  report['sqlBlobEqual'] = back.length === size && back.every((byte, i) => byte === blob[i])
  await conn.exec('DROP TABLE smoke_blob')
}

async function starterDesign(store: AssetStore) {
  const [starter] = await bundledStarterSource.list()
  const hashes: string[] = []
  for (const file of await starter!.assets()) hashes.push((await store.put(file)).sha256)
  const document = starter!.createDocument(hashes)
  const rows: GenerateRow[] = Array.from({ length: ROWS }, (_, i) => ({
    number: i + 1,
    values: Object.fromEntries(
      document.fields.map((f) => [
        f.key,
        f.role === 'name' ? `Person ${i + 1}` : (f.sample ?? 'x'),
      ]),
    ),
  }))
  return { document, rows }
}

async function exportToFolder(
  invoke: Invoke,
  store: AssetStore,
  design: Awaited<ReturnType<typeof starterDesign>>['document'],
  rows: GenerateRow[],
  format: OutputFormat,
): Promise<Report> {
  const sink = await chooseFolder(invoke)(PROJECT)
  if (!sink) throw new Error('No folder')
  const result = await startGenerate(
    {
      kind: 'plain',
      design,
      rows,
      format,
      projectTitle: PROJECT,
      issueDate: new Date(Date.UTC(2027, 0, 1)),
    },
    {
      assets: { read: (key) => store.read(key), imageSize: async () => undefined },
      sink,
      pool: webPool,
    },
  ).result
  return {
    status: result.status,
    issued: result.issued,
    output: result.output,
    threads: result.threads,
    fellBack: result.fellBack,
    elapsedMs: Math.round(result.elapsedMs),
    error: result.error ?? null,
  }
}

async function firstRun(invoke: Invoke, started: Started, report: Report): Promise<void> {
  const db = await ready(started)
  const data = db.data
  const workspace = (await data.workspaces.list()).find((w) => w.kind !== 'team')!
  const store = createAssetStore(data, () => workspace.id)

  await blobRoundTrip(invoke, report, 50_000_000)
  const big = new Uint8Array(50_000_000).fill(9)
  const asset = await timed(report, 'assetPutMs', () =>
    data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'big.bin',
      mime: 'application/octet-stream',
      bytes: big,
    }),
  )
  const read = await timed(report, 'assetReadMs', () => data.assets.bytes(asset.id))
  report['assetEqual'] = read.length === big.length && read[12345] === 9
  await data.assets.delete(asset.id)

  const project = await data.projects.create({ workspaceId: workspace.id, name: PROJECT })
  const { document, rows } = await starterDesign(store)
  await data.designs.create({ projectId: project.id, name: 'Smoke', document: toStored(document) })
  await data.recipients.createList({
    projectId: project.id,
    name: 'Smoke list',
    columns: document.fields.map((f) => f.key),
    rows: rows.map((row) => ({ ...row.values })),
  })

  const pdf = await exportToFolder(invoke, store, document, rows, { type: 'pdf-zip', folder: true })
  report['pdf-zip'] = pdf
  const png = { type: 'png-zip', scale: 1, folder: true } as const
  report['png-zip'] = await exportToFolder(invoke, store, document, rows.slice(0, 3), png)

  const fonts = systemFontSource(invoke)
  const installed = await timed(report, 'fontListMs', () => fonts.list())
  report['installedFonts'] = installed.length
  const picks = [
    installed.find((font) => !font.fromCollection && font.family.startsWith('DejaVu Sans')) ??
      installed.find((font) => !font.fromCollection),
    installed.find((font) => font.fromCollection),
  ]
  report['fonts'] = []
  for (const font of picks) {
    if (!font) continue
    const prepared = prepareFontBytes(font.label, await fonts.read(font))
    const stored = prepared.ok
      ? await store.put({
          kind: 'font',
          name: prepared.name,
          mime: prepared.mime,
          bytes: prepared.bytes,
        })
      : null
    ;(report['fonts'] as unknown[]).push({
      label: font.label,
      fromCollection: font.fromCollection,
      ok: prepared.ok,
      message: prepared.ok ? null : prepared.message,
      sha256: stored?.sha256 ?? null,
    })
  }
}

async function secondRun(invoke: Invoke, started: Started, report: Report): Promise<void> {
  const data = (await ready(started)).data
  const workspace = (await data.workspaces.list()).find((w) => w.kind !== 'team')!
  const project = (await data.projects.list(workspace.id)).find((p) => p.name === PROJECT)
  report['projectFound'] = Boolean(project)
  if (!project) return
  report['designs'] = (await data.designs.list(project.id)).map((d) => d.name)
  const lists = await data.recipients.lists(project.id)
  report['lists'] = lists.map((list) => ({ name: list.name, rows: list.rowCount }))
  report['fontAssets'] = (await data.assets.list(workspace.id, { kind: 'font' })).map((a) => a.name)
  // The first launch left these names in the folder, so each new file gets a number.
  const store = createAssetStore(data, () => workspace.id)
  const { document, rows } = await starterDesign(store)
  const again = { type: 'pdf-zip', folder: true } as const
  report['pdf-zip-again'] = await exportToFolder(invoke, store, document, rows.slice(0, 5), again)
}

export async function runSmoke(invoke: Invoke, started: Started): Promise<void> {
  const report: Report = {
    href: location.href,
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    offscreenCanvas: typeof OffscreenCanvas === 'function',
  }
  const violations: string[] = []
  document.addEventListener('securitypolicyviolation', (event) =>
    violations.push(`${event.violatedDirective} ${event.blockedURI}`),
  )
  let run = 1
  try {
    const deep = await fetch('/projects/none/issue')
    report['deepLinkServesApp'] = deep.ok && (await deep.text()).includes('id="app"')
    const db = await ready(started)
    const workspace = (await db.data.workspaces.list()).find((w) => w.kind !== 'team')!
    const existing = (await db.data.projects.list(workspace.id)).some((p) => p.name === PROJECT)
    run = existing ? 2 : 1
    if (existing) await secondRun(invoke, started, report)
    else await firstRun(invoke, started, report)
    report['ok'] = true
  } catch (error) {
    report['ok'] = false
    report['error'] = error instanceof Error ? `${error.message}\n${error.stack}` : String(error)
  }
  report['cspViolations'] = violations
  const json = JSON.stringify(report, null, 2)
  await blobSaver(invoke)(new Blob([json]), `smoke-report-${run}.json`)
}
