import sqlite3InitModule, { type Database, type SAHPoolUtil } from '@sqlite.org/sqlite-wasm'
import { DATA_SOURCE_METHODS, type ServiceManifest } from '../data-source.ts'
import { StorageError } from '../errors.ts'
import { LOCAL_SERVICE_METHODS } from '../local/index.ts'
import { openDeviceDatabase, type DeviceDatabase } from '../open.ts'
import type { SqlDriver } from '../sql/driver.ts'
import { createSerializedDriver } from '../sql/serialized.ts'
import {
  LOCK_PREFIX,
  type FromWorker,
  type ToWorker,
  type UnsupportedReason,
  type WorkerOpenOptions,
} from './protocol.ts'
import { wasmConnection } from './wasm-connection.ts'

interface WorkerScope {
  postMessage(message: FromWorker): void
  addEventListener(type: 'message', listener: (event: MessageEvent<ToWorker>) => void): void
}

interface OpenState {
  pool: SAHPoolUtil
  db: Database
  driver: SqlDriver
  device: DeviceDatabase
  releaseLock: () => void
}

const scope = self as unknown as WorkerScope
const SAHPOOL = { name: 'certinova-sahpool', directory: '.certinova-sahpool' }
// After a takeover the old tab needs a moment to let go of its file handles.
const OPEN_RETRY_MS = 15_000

let state: OpenState | null = null
let shuttingDown: Promise<void> | null = null

class Unsupported extends Error {
  constructor(
    readonly reason: UnsupportedReason,
    message: string,
  ) {
    super(message)
  }
}

scope.addEventListener('message', (event) => {
  const message = event.data
  if (message.type === 'open')
    void open(message.options).then(post, (error) => post(failure(error)))
  else if (message.type === 'call') void call(message)
  else if (message.type === 'close') void shutdown().then(() => post({ type: 'closed' }))
})

function post(message: FromWorker): void {
  scope.postMessage(message)
}

function failure(error: unknown): FromWorker {
  if (error instanceof Unsupported) {
    return { type: 'unsupported', reason: error.reason, message: error.message }
  }
  if (error instanceof StorageError && error.code === 'schema-too-new') {
    return { type: 'unsupported', reason: 'schema-too-new', message: error.message }
  }
  if (isNamed(error, 'QuotaExceededError')) {
    return { type: 'unsupported', reason: 'storage-full', message: messageOf(error) }
  }
  return { type: 'unsupported', reason: 'init-failed', message: messageOf(error) }
}

async function open(options: WorkerOpenOptions): Promise<FromWorker> {
  if (state) return { type: 'ready', schemaVersion: state.device.migration.to }
  await checkSupport()

  const releaseLock = await acquireLock(options)
  if (!releaseLock) return { type: 'busy' }

  try {
    const sqlite3 = await sqlite3InitModule()
    const pool = await installPool(sqlite3, options.steal)
    if (!pool) {
      releaseLock()
      return { type: 'busy' }
    }
    const db = new pool.OpfsSAHPoolDb(options.filename)
    const driver = createSerializedDriver(wasmConnection(db))
    try {
      await driver.exec('PRAGMA temp_store = MEMORY')
      const device = await openDeviceDatabase(driver, {
        backup: { appVersion: options.appVersion },
      })
      state = { pool, db, driver, device, releaseLock }
      return { type: 'ready', schemaVersion: device.migration.to }
    } catch (error) {
      await driver.close().catch(() => undefined)
      pool.pauseVfs()
      throw error
    }
  } catch (error) {
    releaseLock()
    throw error
  }
}

async function checkSupport(): Promise<void> {
  if (
    typeof FileSystemFileHandle === 'undefined' ||
    !('createSyncAccessHandle' in FileSystemFileHandle.prototype)
  ) {
    throw new Unsupported('no-sync-access-handle', 'This browser cannot open files synchronously')
  }
  try {
    await navigator.storage.getDirectory()
  } catch (error) {
    throw new Unsupported('storage-blocked', messageOf(error))
  }
}

/** Resolves to a release function, or null when another tab holds the database. */
function acquireLock(options: WorkerOpenOptions): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    const lockOptions: LockOptions = options.steal ? { steal: true } : { ifAvailable: true }
    navigator.locks
      .request(LOCK_PREFIX + options.filename, lockOptions, (lock) => {
        if (!lock) {
          resolve(null)
          return undefined
        }
        return new Promise<void>((release) => resolve(release))
      })
      .catch((error: unknown) => {
        // The lock request rejects with AbortError when another tab steals it.
        if (isNamed(error, 'AbortError')) void lost()
        else reject(error)
      })
  })
}

async function installPool(
  sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>>,
  retry: boolean,
): Promise<SAHPoolUtil | null> {
  const deadline = Date.now() + (retry ? OPEN_RETRY_MS : 0)
  for (let attempt = 0; ; attempt++) {
    try {
      return await sqlite3.installOpfsSAHPoolVfs({
        ...SAHPOOL,
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: true,
      } as Parameters<typeof sqlite3.installOpfsSAHPoolVfs>[0])
    } catch (error) {
      if (!isHeldElsewhere(error)) throw error
      if (Date.now() >= deadline) return null
      await new Promise((resolve) => setTimeout(resolve, Math.min(50 * 2 ** attempt, 500)))
    }
  }
}

async function call(message: Extract<ToWorker, { type: 'call' }>): Promise<void> {
  const { id, path, args } = message
  try {
    if (!state) throw new StorageError('closed', 'Database is not open')
    const [root, group, method] = path
    const manifest: ServiceManifest = root === 'data' ? DATA_SOURCE_METHODS : LOCAL_SERVICE_METHODS
    const allowed = Object.hasOwn(manifest, group) && manifest[group]?.includes(method)
    if ((root !== 'data' && root !== 'local') || !allowed) {
      throw new StorageError('invalid', `Unknown method ${path.join('.')}`)
    }
    const target = (state.device[root] as unknown as Record<string, Record<string, unknown>>)[group]
    const fn = target?.[method] as (...params: unknown[]) => Promise<unknown>
    const value = await fn.apply(target, args)
    post({ type: 'result', id, ok: true, value })
  } catch (error) {
    const code = error instanceof StorageError ? error.code : 'internal'
    post({ type: 'result', id, ok: false, error: { code, message: messageOf(error) } })
  }
}

async function lost(): Promise<void> {
  await shutdown()
  post({ type: 'lock-lost' })
}

function shutdown(): Promise<void> {
  shuttingDown ??= (async () => {
    const current = state
    state = null
    if (!current) return
    await current.driver.close().catch(() => undefined)
    try {
      current.pool.pauseVfs()
    } catch {
      // The worker ends next, which releases the handles too.
    }
    current.releaseLock()
  })()
  return shuttingDown
}

function isHeldElsewhere(error: unknown): boolean {
  const text = `${messageOf(error)} ${String((error as { cause?: unknown })?.cause ?? '')}`
  return (
    isNamed(error, 'NoModificationAllowedError') ||
    isNamed((error as { cause?: unknown })?.cause, 'NoModificationAllowedError') ||
    /NoModificationAllowed|Access Handles cannot be created|InvalidStateError/i.test(text)
  )
}

function isNamed(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === name
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
