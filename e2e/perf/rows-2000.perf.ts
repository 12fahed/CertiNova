// 2,000 rows on the web: import, grid scrolling, generation (ZIP of PDFs and one combined PDF),
// pause and cancel while generating, and a verifiable batch. Numbers go to
// <cache>/perf/<browser>.json; docs/performance.md records them and sets the budgets below.
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import {
  createProject,
  createStarterDesign,
  openTeam,
  setUpSigning,
  signIn,
} from '../fixtures/app.ts'
import { expect, test } from '../fixtures/test.ts'
import { CACHE } from '../setup/env.ts'

const ROWS = 2000
const COURSES = ['Robotics', 'Web design', 'Data science', 'Cloud basics', 'Design systems']

/** Budgets in ms, from docs/performance.md (a mid-range laptop, with headroom for CI). */
const BUDGET = {
  import: 3_000,
  scrollFrameMax: 100,
  zipOfPdfs: 2 * 60_000,
  combinedPdf: 60_000,
  verifiable: 150_000,
  pauseReacts: 1_000,
  cancelReacts: 1_000,
}

const results: Record<string, unknown> = {}

function csv(): Buffer {
  const lines = ['Name,Course,Email']
  for (let i = 1; i <= ROWS; i++) {
    const n = String(i).padStart(4, '0')
    lines.push(`Recipient ${n},${COURSES[i % COURSES.length]},recipient${n}@example.test`)
  }
  return Buffer.from(`${lines.join('\n')}\n`)
}

/** Long tasks and JS heap on the page, sampled until `stop()` is called. */
async function startProbes(page: Page) {
  await page.evaluate(() => {
    // Firefox has no long task timing: its numbers stay null.
    const supported = PerformanceObserver.supportedEntryTypes.includes('longtask')
    const probe = { supported, longTasks: [] as number[], heap: 0, timer: 0 }
    ;(window as unknown as { __probe: typeof probe }).__probe = probe
    if (supported) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) probe.longTasks.push(entry.duration)
      }).observe({ type: 'longtask', buffered: false })
    }
    const memory = () =>
      (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ??
      0
    probe.timer = window.setInterval(() => (probe.heap = Math.max(probe.heap, memory())), 250)
  })
  return async () =>
    page.evaluate(() => {
      const probe = (
        window as unknown as {
          __probe: { supported: boolean; longTasks: number[]; heap: number; timer: number }
        }
      ).__probe
      window.clearInterval(probe.timer)
      const tasks = probe.longTasks
      return {
        longTasks: probe.supported ? tasks.length : null,
        longTaskTotalMs: probe.supported ? Math.round(tasks.reduce((sum, d) => sum + d, 0)) : null,
        longTaskMaxMs: probe.supported ? Math.round(Math.max(0, ...tasks)) : null,
        peakHeapMb: probe.heap ? Math.round(probe.heap / 1e5) / 10 : null,
      }
    })
}

async function importCsv(page: Page) {
  await page
    .getByRole('region', { name: 'Recipient lists' })
    .getByRole('button', { name: 'Add list' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'New recipient list' })
  const started = Date.now()
  await dialog
    .getByLabel('Spreadsheet file')
    .setInputFiles({ name: 'recipients-2000.csv', mimeType: 'text/csv', buffer: csv() })
  await expect(dialog.getByText(`${ROWS.toLocaleString('en-US')} rows · 3 columns`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Create list' }).click()
  await page.waitForURL(/\/recipients\//)
  await expect(page.getByRole('grid', { name: 'Recipients' }).getByRole('row').nth(1)).toBeVisible()
  return Date.now() - started
}

/** Scrolls the grid to the end in steps; returns the longest frame and the time to the last row. */
async function scrollGrid(page: Page) {
  return page.evaluate(async (rows) => {
    const grid = document.querySelector('[role=grid]')!
    let scroller: HTMLElement | null = grid as HTMLElement
    while (scroller && scroller.scrollHeight <= scroller.clientHeight) {
      scroller = scroller.parentElement
    }
    if (!scroller) throw new Error('no scrolling container')
    const frames: number[] = []
    let last = performance.now()
    let running = true
    const tick = (now: number) => {
      frames.push(now - last)
      last = now
      if (running) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const started = performance.now()
    for (let top = 0; top <= scroller.scrollHeight; top += scroller.clientHeight) {
      scroller.scrollTop = top
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    scroller.scrollTop = scroller.scrollHeight
    while (!grid.textContent?.includes(`Recipient ${String(rows).padStart(4, '0')}`)) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    const toEnd = performance.now() - started
    running = false
    return { frameMaxMs: Math.round(Math.max(...frames)), toLastRowMs: Math.round(toEnd) }
  }, ROWS)
}

async function chooseFormat(page: Page, format: string) {
  await page
    .getByRole('group', { name: 'Download as' })
    .getByRole('button', { name: format })
    .click()
}

/** Generates with probes on; pauses once at about a quarter to time the reaction. */
async function generate(page: Page, format: string) {
  await chooseFormat(page, format)
  const stop = await startProbes(page)
  const progress = page.getByTestId('run-progress')
  const download = page.waitForEvent('download', { timeout: 20 * 60_000 })
  const started = Date.now()
  await page
    .getByRole('button', { name: `Issue ${ROWS.toLocaleString('en-US')} certificates` })
    .click()
  await expect(progress).toBeVisible()
  await expect
    .poll(
      async () => Number(await progress.getByRole('progressbar').getAttribute('aria-valuenow')),
      {
        timeout: 5 * 60_000,
      },
    )
    .toBeGreaterThanOrEqual(ROWS / 4)
  const pauseAt = Date.now()
  await progress.getByRole('button', { name: 'Pause' }).click()
  await expect(progress.getByRole('status')).toContainText('Paused', {
    timeout: BUDGET.pauseReacts,
  })
  const pauseMs = Date.now() - pauseAt
  const done = Number(await progress.getByRole('progressbar').getAttribute('aria-valuenow'))
  await page.waitForTimeout(1500)
  const after = Number(await progress.getByRole('progressbar').getAttribute('aria-valuenow'))
  const pausedMs = 1500
  await progress.getByRole('button', { name: 'Resume' }).click()
  const file = await download
  const totalMs = Date.now() - started - pausedMs
  const size = statSync(await file.path()).size
  await expect(page.getByRole('region', { name: /certificates issued/ })).toBeVisible()
  const probes = await stop()
  await page.getByRole('button', { name: 'Done' }).click()
  return {
    totalMs,
    perCertificateMs: Math.round((totalMs / ROWS) * 10) / 10,
    outputMb: Math.round(size / 1e5) / 10,
    file: file.suggestedFilename(),
    pauseReactsMs: pauseMs,
    rowsDrawnWhilePaused: after - done,
    ...probes,
  }
}

async function cancelReaction(page: Page) {
  await chooseFormat(page, 'ZIP of PDFs')
  const progress = page.getByTestId('run-progress')
  await page
    .getByRole('button', { name: `Issue ${ROWS.toLocaleString('en-US')} certificates` })
    .click()
  await expect
    .poll(async () => Number(await progress.getByRole('progressbar').getAttribute('aria-valuenow')))
    .toBeGreaterThanOrEqual(100)
  const at = Date.now()
  await progress.getByRole('button', { name: 'Cancel' }).click()
  await expect(progress).toBeHidden({ timeout: BUDGET.cancelReacts })
  const ms = Date.now() - at
  const done = page.getByRole('button', { name: 'Done' })
  if (await done.isVisible()) await done.click()
  return ms
}

test.describe.configure({ mode: 'serial' })

test.afterAll(({ browserName }) => {
  const dir = join(CACHE, 'perf')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${browserName}.json`), `${JSON.stringify(results, null, 2)}\n`)
  console.log(JSON.stringify(results, null, 2))
})

test('plain: import, scroll, ZIP of PDFs, combined PDF, pause and cancel', async ({ page }) => {
  await createProject(page, 'Perf 2000')
  await createStarterDesign(page, /Modern completion/)

  const importMs = await importCsv(page)
  results['importMs'] = importMs
  expect(importMs).toBeLessThan(BUDGET.import)

  const scroll = await scrollGrid(page)
  results['gridScroll'] = scroll
  expect(scroll.frameMaxMs).toBeLessThan(BUDGET.scrollFrameMax)

  await page.goto(page.url().replace(/\/recipients\/.*/, '/issue'))
  await expect(
    page.getByText(`All ${ROWS.toLocaleString('en-US')} rows are ready to issue.`),
  ).toBeVisible()

  const zip = await generate(page, 'ZIP of PDFs')
  results['zipOfPdfs'] = zip
  expect(zip.totalMs).toBeLessThan(BUDGET.zipOfPdfs)
  const combined = await generate(page, 'One combined PDF')
  results['combinedPdf'] = combined
  expect(combined.totalMs).toBeLessThan(BUDGET.combinedPdf)

  results['cancelReactsMs'] = await cancelReaction(page)
})

test('verifiable: 2,000 certificates signed on this device', async ({ page, makeUser }) => {
  const user = await makeUser('Perf issuer')
  await signIn(page, user)
  await openTeam(page)
  await setUpSigning(page)
  await createProject(page, 'Perf verifiable')
  await createStarterDesign(page, /Modern completion/)
  await importCsv(page)
  await page.goto(page.url().replace(/\/recipients\/.*/, '/issue'))
  await expect(page.getByText('Signed by')).toBeVisible()
  await page.getByLabel('Show the certificate image on the verify page').setChecked(false)
  const verifiable = await generate(page, 'ZIP of PDFs')
  results['verifiable'] = verifiable
  expect(verifiable.totalMs).toBeLessThan(BUDGET.verifiable)
})
