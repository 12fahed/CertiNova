import type { Started } from '@/bootstrap.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { createAssetStore } from '@/lib/render/asset-store.ts'
import { bundledStarterSource } from '@/lib/studio/bundled-starters.ts'
import type { Invoke } from '../platform/ipc.ts'
import { blobSaver } from '../platform/outputs.ts'
import {
  button,
  byTestId,
  choose,
  frameProbe,
  hasText,
  nextFrame,
  region,
  setFile,
  waitFor,
} from './dom.ts'

/**
 * Measuring builds only (`VITE_DESKTOP_PERF=true`, Rust built with the `smoke` feature and
 * `CERTINOVA_SMOKE_DIR` set): 20,000 rows through the app as a person would use it. Imports a
 * CSV, scrolls the grid, exports PDF files and PNG files into the folder, a ZIP of PDFs and one
 * combined PDF, pausing each once, and cancels a run. Writes `perf-report.json` into the folder;
 * `scripts/perf.ts` adds memory, file and database sizes. A later launch on the same data only
 * reports how long the app took to open (`perf-relaunch-<n>.json`).
 */
// VITE_DESKTOP_PERF_ROWS: fewer rows, to try the run quickly.
const ROWS = Number(import.meta.env.VITE_DESKTOP_PERF_ROWS ?? 20_000)
const PROJECT = 'Perf 20000'
const COURSES = ['Robotics', 'Web design', 'Data science', 'Cloud basics', 'Design systems']
const ISSUE = `Issue ${ROWS.toLocaleString('en-US')} certificates`
const RUN_TIMEOUT = 60 * 60_000

type Report = Record<string, unknown>

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function csv(): string {
  const lines = ['Name,Course,Email']
  for (let i = 1; i <= ROWS; i++) {
    const n = String(i).padStart(5, '0')
    lines.push(`Recipient ${n},${COURSES[i % COURSES.length]},recipient${n}@example.test`)
  }
  return `${lines.join('\n')}\n`
}

async function ready(started: Started) {
  return waitFor('the database', () => {
    const state = started.database.state.value
    if (state.status === 'unsupported') throw new Error(`Database: ${state.message}`)
    return state.status === 'ready' ? state.db : null
  })
}

/** The personal workspace, which the app creates on first launch once the database is open. */
async function personal(started: Started) {
  const data = (await ready(started)).data
  for (;;) {
    const workspace = (await data.workspaces.list()).find((w) => w.kind !== 'team')
    if (workspace) return { data, workspace }
    await sleep(50)
  }
}

async function setUp(started: Started): Promise<string> {
  const { data, workspace } = await personal(started)
  const store = createAssetStore(data, () => workspace.id)
  const starter = (await bundledStarterSource.list()).find((s) => s.name === 'Modern completion')!
  const hashes: string[] = []
  for (const file of await starter.assets()) hashes.push((await store.put(file)).sha256)
  const project = await data.projects.create({ workspaceId: workspace.id, name: PROJECT })
  const document = starter.createDocument(hashes)
  await data.designs.create({ projectId: project.id, name: 'Perf', document: toStored(document) })
  return project.id
}

async function importCsv(): Promise<number> {
  const lists = await waitFor('the recipient lists', () => region('Recipient lists'))
  button('Add list', lists)!.click()
  const input = await waitFor('the file input', () =>
    document.querySelector<HTMLInputElement>('input[aria-label="Spreadsheet file"]'),
  )
  const file = new File([csv()], 'recipients-20000.csv', { type: 'text/csv' })
  const started = performance.now()
  setFile(input, file)
  await waitFor('the preview', () => hasText(`${ROWS.toLocaleString('en-US')} rows · 3 columns`))
  button('Create list')!.click()
  await waitFor(
    'the grid',
    () => document.querySelectorAll('[role="grid"] [role="row"]').length > 1,
  )
  return Math.round(performance.now() - started)
}

/** Scrolls the grid to the end one screen per frame, like the web measurement. */
async function scrollGrid() {
  const grid = document.querySelector<HTMLElement>('[role="grid"]')!
  let scroller: HTMLElement | null = grid
  while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
    scroller = scroller.parentElement
  }
  if (!scroller) throw new Error('No scrolling container')
  const stop = frameProbe()
  const started = performance.now()
  for (let top = 0; top <= scroller.scrollHeight; top += scroller.clientHeight) {
    scroller.scrollTop = top
    await nextFrame()
  }
  scroller.scrollTop = scroller.scrollHeight
  await waitFor('the last row', () => hasText(`Recipient ${String(ROWS).padStart(5, '0')}`, grid))
  const toLastRowMs = Math.round(performance.now() - started)
  return { ...stop(), toLastRowMs }
}

interface RunOptions {
  readonly format: string
  readonly scale?: string
  readonly saveAs?: 'Files in a folder' | 'One ZIP file'
}

async function setUpRun({ format, scale, saveAs }: RunOptions): Promise<void> {
  await choose('Download as', format)
  if (scale) await choose('Image size', scale)
  if (saveAs) await choose('Save as', saveAs)
}

const progressNow = (progress: HTMLElement) =>
  Number(progress.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow') ?? 0)

/** One export of every row, paused once at about a quarter for 1.5 s. Paused time is left out. */
async function issueAll(invoke: Invoke, key: string, options: RunOptions): Promise<Report> {
  await setUpRun(options)
  const frames = frameProbe()
  const startedAt = Date.now()
  const started = performance.now()
  button(ISSUE)!.click()
  const progress = await waitFor('the progress', () => byTestId('run-progress'))
  await waitFor('a quarter', () => progressNow(progress) >= ROWS / 4, RUN_TIMEOUT)
  const pauseAt = performance.now()
  button('Pause', progress)!.click()
  const status = progress.querySelector('[role="status"]')!
  await waitFor('Paused', () => hasText('Paused', status), 10_000)
  const pauseReactsMs = Math.round(performance.now() - pauseAt)
  const atPause = progressNow(progress)
  await sleep(1500)
  const drawnWhilePaused = progressNow(progress) - atPause
  const pausedMs = performance.now() - pauseAt
  button('Resume', progress)!.click()
  const result = await waitFor('the result', () => byTestId('run-result'), RUN_TIMEOUT)
  const totalMs = Math.round(performance.now() - started - pausedMs)
  const report = {
    totalMs,
    perCertificateMs: Math.round((totalMs / ROWS) * 100) / 100,
    pauseReactsMs,
    drawnWhilePaused,
    ...frames(),
    result: result.textContent?.replace(/\s+/g, ' ').trim().slice(0, 300),
    startedAt,
    endedAt: Date.now(),
  }
  button('Done', result)!.click()
  // Tells scripts/perf.ts that a run ended, so it can measure the file before the next one.
  await blobSaver(invoke)(new Blob([key]), `perf-step-${key}.json`)
  await waitFor('the form', () => button(ISSUE))
  return report
}

async function cancelRun(): Promise<number> {
  await setUpRun({ format: 'PDF files', saveAs: 'One ZIP file' })
  button(ISSUE)!.click()
  const progress = await waitFor('the progress', () => byTestId('run-progress'))
  await waitFor('100 rows', () => progressNow(progress) >= 100, RUN_TIMEOUT)
  const at = performance.now()
  button('Cancel', progress)!.click()
  await waitFor('the run to stop', () => !byTestId('run-progress'), 10_000)
  const ms = Math.round(performance.now() - at)
  const result = byTestId('run-result')
  if (result) button('Done', result)?.click()
  return ms
}

async function timed<T>(report: Report, key: string, work: () => Promise<T>): Promise<T> {
  const startedAt = Date.now()
  const value = await work()
  report[`${key}Phase`] = { startedAt, endedAt: Date.now() }
  return value
}

async function measure(invoke: Invoke, started: Started, report: Report): Promise<void> {
  const projectId = await setUp(started)
  button('Dismiss usage notice')?.click()
  await started.router.push(`/projects/${projectId}`)
  report['importMs'] = await timed(report, 'import', importCsv)
  report['gridScroll'] = await timed(report, 'scroll', scrollGrid)
  await started.router.push(`/projects/${projectId}/issue`)
  await waitFor('ready rows', () =>
    hasText(`All ${ROWS.toLocaleString('en-US')} rows are ready to issue.`),
  )
  report['pdfFiles'] = await issueAll(invoke, 'pdfFiles', {
    format: 'PDF files',
    saveAs: 'Files in a folder',
  })
  report['pngFiles'] = await issueAll(invoke, 'pngFiles', {
    format: 'PNG images',
    scale: 'Screen',
    saveAs: 'Files in a folder',
  })
  report['zipOfPdfs'] = await issueAll(invoke, 'zipOfPdfs', {
    format: 'PDF files',
    saveAs: 'One ZIP file',
  })
  report['combinedPdf'] = await issueAll(invoke, 'combinedPdf', { format: 'One combined PDF' })
  report['cancelReactsMs'] = await timed(report, 'cancel', cancelRun)
}

export async function runPerf(invoke: Invoke, started: Started): Promise<void> {
  const report: Report = { userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency }
  let name = 'perf-report.json'
  try {
    const { data, workspace } = await personal(started)
    const existing = (await data.projects.list(workspace.id)).some((p) => p.name === PROJECT)
    // Since the page started loading.
    report['databaseReadyMs'] = Math.round(performance.now())
    if (existing) {
      // A relaunch on the measured data: only how long the app took to open.
      await waitFor('the home page', () => document.querySelector('main'))
      report['homeReadyMs'] = Math.round(performance.now())
      name = `perf-relaunch-${Date.now()}.json`
    } else {
      await measure(invoke, started, report)
    }
    report['ok'] = true
  } catch (error) {
    report['ok'] = false
    report['error'] = error instanceof Error ? `${error.message}\n${error.stack}` : String(error)
  }
  await blobSaver(invoke)(new Blob([JSON.stringify(report, null, 2)]), name)
}
