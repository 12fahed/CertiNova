// Starts what the specs need, or reuses what is already running:
// - the local Supabase stack must be up (`supabase start`); its keys are read at run time;
// - the directory Worker under `wrangler dev`, with throwaway vars and its own D1 state;
// - production builds of the web app and the verify page, served with their `_headers`.
// Everything the specs read is passed on in process.env.
import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CACHE,
  directoryPublicKey,
  directorySeed,
  E2E,
  PORTS,
  readSupabaseEnv,
  ROOT,
  URLS,
  type SupabaseEnv,
} from './env.ts'
import { serveStatic, type StaticSite } from './serve.ts'

const DIRECTORY = join(ROOT, 'workers', 'directory')
const LOGS = join(CACHE, 'logs')

async function answers(url: string): Promise<Response | null> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(2000) })
  } catch {
    return null
  }
}

async function waitFor(url: string, child: ChildProcess, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${url}: the server exited (${child.exitCode})`)
    if ((await answers(url))?.ok) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`${url} did not answer in ${timeoutMs / 1000} s`)
}

function run(
  command: string,
  args: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv; log: string },
) {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })
  const log = createWriteStream(join(LOGS, options.log))
  child.stdout?.pipe(log)
  child.stderr?.pipe(log)
  return child
}

function finished(child: ChildProcess, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${what} failed (${code}): see e2e/.cache/logs`)),
    )
  })
}

function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.pid === undefined) return
  try {
    // The whole group: pnpm/npx start wrangler and workerd under it.
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
}

function workerVars(supabase: SupabaseEnv): string {
  const vars = {
    ALLOWED_ORIGINS: `${URLS.web},${URLS.verify}`,
    SUPABASE_URL: supabase.url,
    SUPABASE_ANON_KEY: supabase.anonKey,
    DIRECTORY_SIGNING_KEY: directorySeed().toString('base64url'),
    STORAGE_S3_ENDPOINT: `${supabase.url}/storage/v1/s3`,
    STORAGE_S3_REGION: 'local',
    STORAGE_BUCKET_DESIGNS: 'design-snapshots',
    STORAGE_BUCKET_BACKUPS: 'backups',
    STORAGE_ACCESS_KEY_ID: supabase.s3KeyId,
    STORAGE_SECRET_ACCESS_KEY: supabase.s3Secret,
  }
  return Object.entries(vars)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n')
}

async function startDirectory(supabase: SupabaseEnv): Promise<ChildProcess | null> {
  const existing = await answers(`${URLS.directory}/v1/directory-key`)
  if (existing?.ok) {
    const { publicKey } = (await existing.json()) as { publicKey?: string }
    if (publicKey !== directoryPublicKey()) {
      throw new Error(
        `Port ${PORTS.directory} has another directory: stop it or set E2E_PORT_BASE.`,
      )
    }
    return null
  }
  const state = join(CACHE, 'wrangler-state')
  rmSync(state, { recursive: true, force: true })
  const vars = join(CACHE, 'directory.env')
  writeFileSync(vars, workerVars(supabase), { mode: 0o600 })
  for (const database of ['certinova-directory', 'certinova-metrics']) {
    const migrate = run(
      'pnpm',
      ['exec', 'wrangler', 'd1', 'migrations', 'apply', database, '--local', '--persist-to', state],
      { cwd: DIRECTORY, log: `migrate-${database}.log`, env: { CI: 'true' } },
    )
    await finished(migrate, `D1 migrations (${database})`)
  }
  const child = run(
    'pnpm',
    [
      'exec',
      'wrangler',
      'dev',
      '--port',
      String(PORTS.directory),
      '--ip',
      'localhost',
      '--persist-to',
      state,
      '--env-file',
      vars,
      '--show-interactive-dev-session=false',
    ],
    { cwd: DIRECTORY, log: 'directory.log' },
  )
  await waitFor(`${URLS.directory}/health`, child, 90_000)
  return child
}

async function buildApps(supabase: SupabaseEnv): Promise<void> {
  const envDir = join(CACHE, 'no-env')
  mkdirSync(envDir, { recursive: true })
  const common = { VITE_DIRECTORY_URL: URLS.directory }
  const apps = {
    web: {
      ...common,
      VITE_SUPABASE_URL: supabase.url,
      VITE_SUPABASE_ANON_KEY: supabase.anonKey,
      VITE_VERIFY_ORIGIN: URLS.verify,
      VITE_TURNSTILE_SITE_KEY: '',
      VITE_AUTH_GOOGLE: '',
    },
    verify: { ...common, VITE_DIRECTORY_KEY: directoryPublicKey() },
  }
  await Promise.all(
    Object.entries(apps).map(([app, env]) => {
      const child = run(
        process.execPath,
        [join(E2E, 'setup', 'build-app.ts'), app, join(CACHE, 'builds', app), envDir],
        { cwd: E2E, env, log: `build-${app}.log` },
      )
      return finished(child, `${app} build`)
    }),
  )
}

/** Another run (`pnpm e2e:serve`) may already serve the same build folders. */
async function serveUnlessRunning(dir: string, port: number): Promise<StaticSite | null> {
  if (await answers(`http://localhost:${port}/`)) return null
  return serveStatic(dir, port, 'spa')
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  mkdirSync(LOGS, { recursive: true })
  const supabase = readSupabaseEnv()
  const reuseBuilds =
    process.env['E2E_REUSE_BUILDS'] === '1' &&
    ['web', 'verify'].every((app) => existsSync(join(CACHE, 'builds', app, '_headers')))

  const [directory] = await Promise.all([
    startDirectory(supabase),
    reuseBuilds ? Promise.resolve() : buildApps(supabase),
  ])
  const sites = (
    await Promise.all([
      serveUnlessRunning(join(CACHE, 'builds', 'web'), PORTS.web),
      serveUnlessRunning(join(CACHE, 'builds', 'verify'), PORTS.verify),
    ])
  ).filter((site): site is StaticSite => site !== null)

  Object.assign(process.env, {
    E2E_SUPABASE_URL: supabase.url,
    E2E_SUPABASE_ANON_KEY: supabase.anonKey,
    E2E_SUPABASE_SERVICE_KEY: supabase.serviceKey,
  })

  return async () => {
    await Promise.all(sites.map((site) => site.close()))
    if (directory) stop(directory)
    // specs/guard.spec.ts blocks this URL on purpose.
    const reports = sites
      .flatMap((site) => site.reports)
      .filter((report) => !report.includes('csp-control.invalid'))
    writeFileSync(join(CACHE, 'csp-reports.json'), JSON.stringify(reports, null, 2))
    if (reports.length > 0) {
      throw new Error(`${reports.length} CSP violation report(s): see e2e/.cache/csp-reports.json`)
    }
  }
}
