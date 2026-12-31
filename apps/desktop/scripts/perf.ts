// Runs the 20,000-row measurement (src/perf/perf.ts) against a measuring build and adds what
// the page cannot see: memory of the app and its WebKit processes, file and database sizes.
//
//   VITE_DESKTOP_PERF=true VITE_DIRECTORY_URL= pnpm desktop build --features smoke --no-bundle
//   pnpm --filter @certinova/desktop perf [--out <dir>] [--binary <path>]
//
// Everything goes to a fresh folder: the exports, the app's data (XDG_DATA_HOME), and
// perf-results.json. Then the app is killed and opened again three times on the same data, to
// catch a launch that hangs after a killed one. Fails when a number is over its budget
// (docs/performance.md).
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Budgets in ms and MB, from docs/performance.md. */
export const BUDGET = {
  importMs: 15_000,
  scrollFrameMaxMs: 100,
  pdfFilesMs: 15 * 60_000,
  pngFilesMs: 20 * 60_000,
  zipOfPdfsMs: 15 * 60_000,
  combinedPdfMs: 5 * 60_000,
  reactsMs: 1_000,
  peakRssMb: 2_500,
  relaunchMs: 15_000,
}

const RUN_TIMEOUT_MS = 2 * 60 * 60_000
const RELAUNCHES = 3

type Json = Record<string, unknown>

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(name)
  return at >= 0 ? process.argv[at + 1]! : fallback
}

/** Processes under `pid`, from /proc (Linux). */
export function descendants(pid: number, parents: ReadonlyMap<number, number>): number[] {
  const found: number[] = []
  const queue = [pid]
  while (queue.length) {
    const parent = queue.shift()!
    for (const [child, of] of parents) {
      if (of === parent) {
        found.push(child)
        queue.push(child)
      }
    }
  }
  return found
}

function processTable(): Map<number, number> {
  const parents = new Map<number, number>()
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8')
      // pid (comm) state ppid …; comm may hold spaces and parentheses.
      const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])
      parents.set(Number(name), ppid)
    } catch {
      // Gone while listing.
    }
  }
  return parents
}

function rssMb(pid: number): { name: string; mb: number } | null {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8')
    const name = /^Name:\s+(.+)$/m.exec(status)?.[1] ?? '?'
    const kb = Number(/^VmRSS:\s+(\d+) kB$/m.exec(status)?.[1] ?? 0)
    return { name, mb: kb / 1024 }
  } catch {
    return null
  }
}

interface Sample {
  readonly at: number
  readonly app: number
  readonly web: number
  readonly total: number
}

/** RSS of the app, of WebKit's web processes, and of the whole tree, every half second. */
function sampleMemory(pid: number) {
  const samples: Sample[] = []
  const timer = setInterval(() => {
    const app = rssMb(pid)?.mb ?? 0
    let web = 0
    let total = app
    for (const child of descendants(pid, processTable())) {
      const rss = rssMb(child)
      if (!rss) continue
      total += rss.mb
      if (rss.name.startsWith('WebKitWebProces')) web += rss.mb
    }
    samples.push({ at: Date.now(), app, web, total })
  }, 500)
  return { samples, stop: () => clearInterval(timer) }
}

/** Peak memory in a time window, MB. */
export function peak(samples: readonly Sample[], from = 0, to = Infinity) {
  const within = samples.filter((s) => s.at >= from && s.at <= to)
  const max = (key: 'app' | 'web' | 'total') =>
    Math.round(Math.max(0, ...within.map((s) => s[key])))
  return { appMb: max('app'), webMb: max('web'), totalMb: max('total') }
}

/** ZIP sizes (MB) when each run ends: the next run writes a ZIP of the same name. */
function watchSteps(dir: string) {
  const zips = new Map<string, number>()
  const timer = setInterval(() => {
    for (const name of readdirSync(dir)) {
      const key = /^perf-step-(\w+)\.json$/.exec(name)?.[1]
      if (!key || zips.has(key)) continue
      zips.set(key, sizeOf(dir, (n) => n.endsWith('.zip')).mb)
    }
  }, 250)
  return { zips, stop: () => clearInterval(timer) }
}

function launch(binary: string, env: NodeJS.ProcessEnv): ChildProcess {
  return spawn(binary, [], { env, stdio: ['ignore', 'ignore', 'inherit'] })
}

async function waitForFile(dir: string, match: (name: string) => boolean, timeoutMs: number) {
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const name = readdirSync(dir).find(match)
    if (name) return join(dir, name)
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  return null
}

async function kill(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill(signal)
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))])
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
}

function sizeOf(dir: string, match: (name: string) => boolean) {
  let bytes = 0
  let files = 0
  for (const name of readdirSync(dir)) {
    if (!match(name)) continue
    bytes += statSync(join(dir, name)).size
    files++
  }
  return { files, mb: Math.round(bytes / 1e5) / 10 }
}

export function overBudget(results: Json): string[] {
  const run = (key: string) => (results[key] as { totalMs?: number; pauseReactsMs?: number }) ?? {}
  const checks: [string, number | undefined, number][] = [
    ['import', results['importMs'] as number, BUDGET.importMs],
    [
      'scroll frame',
      (results['gridScroll'] as { frameMaxMs?: number })?.frameMaxMs,
      BUDGET.scrollFrameMaxMs,
    ],
    ['PDF files', run('pdfFiles').totalMs, BUDGET.pdfFilesMs],
    ['PNG files', run('pngFiles').totalMs, BUDGET.pngFilesMs],
    ['ZIP of PDFs', run('zipOfPdfs').totalMs, BUDGET.zipOfPdfsMs],
    ['combined PDF', run('combinedPdf').totalMs, BUDGET.combinedPdfMs],
    ['cancel', results['cancelReactsMs'] as number, BUDGET.reactsMs],
    ['peak memory', (results['memory'] as { totalMb?: number })?.totalMb, BUDGET.peakRssMb],
  ]
  for (const key of ['pdfFiles', 'pngFiles', 'zipOfPdfs', 'combinedPdf']) {
    checks.push([`${key} pause`, run(key).pauseReactsMs, BUDGET.reactsMs])
  }
  return checks
    .filter(([, value, budget]) => value === undefined || value > budget)
    .map(([name, value, budget]) => `${name}: ${value ?? 'missing'} (budget ${budget})`)
}

async function main(): Promise<void> {
  const binary = arg('--binary', join(root, 'src-tauri/target/release/certinova-desktop'))
  const out = arg('--out', mkdtempSync(join(tmpdir(), 'certinova-perf-')))
  const exports = join(out, 'exports')
  const data = join(out, 'data')
  mkdirSync(exports, { recursive: true })
  mkdirSync(data, { recursive: true })
  const env = {
    ...process.env,
    CERTINOVA_SMOKE_DIR: exports,
    XDG_DATA_HOME: data,
    XDG_CONFIG_HOME: join(out, 'config'),
    XDG_CACHE_HOME: join(out, 'cache'),
  }
  console.log(`perf: ${binary}\nperf: results in ${out}`)

  const app = launch(binary, env)
  const memory = sampleMemory(app.pid!)
  const steps = watchSteps(exports)
  const report = await waitForFile(exports, (n) => n === 'perf-report.json', RUN_TIMEOUT_MS)
  memory.stop()
  steps.stop()
  // Killed, as a crash or a power cut would end it: the relaunches below start from this.
  await kill(app, 'SIGKILL')
  if (!report) throw new Error('No perf-report.json: the run did not finish')

  const results = JSON.parse(readFileSync(report, 'utf8')) as Json
  results['memory'] = peak(memory.samples)
  for (const key of ['pdfFiles', 'pngFiles', 'zipOfPdfs', 'combinedPdf']) {
    const run = results[key] as { startedAt: number; endedAt: number } | undefined
    if (run) {
      Object.assign(run, {
        memory: peak(memory.samples, run.startedAt, run.endedAt),
        zipMb: steps.zips.get(key) ?? null,
      })
    }
  }
  const database = join(data, 'org.certinova.desktop', 'certinova.sqlite3')
  results['databaseMb'] =
    Math.round(
      ['', '-wal']
        .map((suffix) => (existsSync(database + suffix) ? statSync(database + suffix).size : 0))
        .reduce((a, b) => a + b, 0) / 1e5,
    ) / 10
  results['outputs'] = {
    pdf: sizeOf(exports, (n) => n.endsWith('.pdf')),
    png: sizeOf(exports, (n) => n.endsWith('.png')),
  }

  const relaunches: Json[] = []
  for (let i = 0; i < (results['ok'] === true ? RELAUNCHES : 0); i++) {
    const started = Date.now()
    const again = launch(binary, env)
    const done = await waitForFile(
      exports,
      (n) => n.startsWith('perf-relaunch-') && statSync(join(exports, n)).mtimeMs >= started,
      60_000,
    )
    relaunches.push(
      done
        ? { ok: true, ms: Date.now() - started, ...JSON.parse(readFileSync(done, 'utf8')) }
        : { ok: false, hung: true },
    )
    await kill(again, 'SIGKILL')
  }
  results['relaunches'] = relaunches

  const problems = overBudget(results)
  for (const relaunch of relaunches) {
    if (!relaunch['ok']) problems.push('a relaunch after a killed launch did not open')
    else if ((relaunch['ms'] as number) > BUDGET.relaunchMs) {
      problems.push(`relaunch: ${String(relaunch['ms'])} (budget ${BUDGET.relaunchMs})`)
    }
  }
  if (results['ok'] !== true) problems.unshift(`the run failed: ${String(results['error'])}`)
  results['overBudget'] = problems
  writeFileSync(join(out, 'perf-results.json'), `${JSON.stringify(results, null, 2)}\n`)
  console.log(JSON.stringify(results, null, 2))
  for (const problem of problems) console.error(`perf: ${problem}`)
  if (problems.length > 0) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
