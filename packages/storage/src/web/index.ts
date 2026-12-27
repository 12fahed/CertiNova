import type { DataSource } from '../data-source.ts'
import { StorageError } from '../errors.ts'
import type { LocalServices } from '../local/manifest.ts'
import { DATABASE_FILENAME } from '../constants.ts'
import { WorkerClient } from './client.ts'
import type { UnsupportedReason } from './protocol.ts'

export type { UnsupportedReason } from './protocol.ts'

export interface OpenLocalDatabaseOptions {
  /** Database file inside the pool. Tests use their own. */
  filename?: string
  /** Ask the browser to keep the data under storage pressure. Default true. */
  requestPersistence?: boolean
  /** Written into backups. */
  appVersion?: string
  /** Replaces the default worker, for tests or custom bundling. */
  createWorker?: () => Worker
  /** How long to wait for the worker to open the database. Default 30 s. */
  timeoutMs?: number
}

export interface LockLostEvent {
  /** "Use here": takes the database back from the other tab. */
  takeOver(): Promise<OpenResult>
}

export interface StorageEstimate {
  usage: number
  quota: number
}

export interface ReadyDatabase {
  kind: 'ready'
  data: DataSource
  local: LocalServices
  /** True when the browser promised not to evict the data. */
  persisted: boolean
  schemaVersion: number
  /**
   * Another tab took the database. All calls now reject with code `lock-lost`.
   * Returns an unsubscribe function.
   */
  onLockLost(listener: (event: LockLostEvent) => void): () => void
  /** Asks again, for example from a button click. Returns the new state. */
  requestPersistence(): Promise<boolean>
  storageEstimate(): Promise<StorageEstimate | null>
  /** Closes the database and lets other tabs open it. */
  close(): Promise<void>
}

export interface BusyDatabase {
  kind: 'busy'
  /** "Use here": takes the database from the other tab, which is told and closes it. */
  takeOver(): Promise<OpenResult>
}

export interface UnsupportedDatabase {
  kind: 'unsupported'
  reason: UnsupportedReason
  message: string
}

export type OpenResult = ReadyDatabase | BusyDatabase | UnsupportedDatabase

/** Opens the device database in a worker. Never throws: failures come back as `unsupported`. */
export function openLocalDatabase(options: OpenLocalDatabaseOptions = {}): Promise<OpenResult> {
  return open(options, false)
}

async function open(options: OpenLocalDatabaseOptions, steal: boolean): Promise<OpenResult> {
  const missing = missingFeature()
  if (missing) return unsupported(missing, 'This browser cannot store data on the device')

  let client: WorkerClient
  try {
    client = new WorkerClient((options.createWorker ?? defaultWorker)())
  } catch (error) {
    return unsupported('init-failed', String(error))
  }

  const persistence = options.requestPersistence === false ? persisted() : requestPersistence()
  const answer = client.next(
    (message) =>
      message.type === 'ready' || message.type === 'busy' || message.type === 'unsupported'
        ? message
        : undefined,
    options.timeoutMs ?? 30_000,
  )
  client.send({
    type: 'open',
    options: {
      filename: options.filename ?? `/${DATABASE_FILENAME}`,
      steal,
      appVersion: options.appVersion ?? '0.0.0',
    },
  })

  let message
  try {
    message = await answer
  } catch (error) {
    client.fail(new StorageError('closed', 'Database did not open'))
    return unsupported('init-failed', error instanceof Error ? error.message : String(error))
  }

  if (message.type === 'busy') {
    client.fail(new StorageError('closed', 'Database is open in another tab'))
    return { kind: 'busy', takeOver: () => open(options, true) }
  }
  if (message.type === 'unsupported') {
    client.fail(new StorageError('closed', message.message))
    return unsupported(message.reason, message.message)
  }

  const listeners = new Set<(event: LockLostEvent) => void>()
  const lostEvent: LockLostEvent = { takeOver: () => open(options, true) }
  void client
    .next((m) => (m.type === 'lock-lost' ? m : undefined), null)
    .then(
      () => {
        client.fail(new StorageError('lock-lost', 'The database is open in another tab'))
        for (const listener of [...listeners]) listener(lostEvent)
      },
      () => undefined,
    )

  let persistedNow = await persistence
  return {
    kind: 'ready',
    data: client.data,
    local: client.local,
    persisted: persistedNow,
    schemaVersion: message.schemaVersion,
    onLockLost(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async requestPersistence() {
      persistedNow = await requestPersistence()
      return persistedNow
    },
    storageEstimate,
    async close() {
      const closed = client.next((m) => (m.type === 'closed' ? m : undefined), 10_000)
      client.send({ type: 'close' })
      await closed.catch(() => undefined)
      listeners.clear()
      client.fail(new StorageError('closed', 'Database is closed'))
    },
  }
}

function defaultWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
    name: 'certinova-database',
  })
}

function missingFeature(): UnsupportedReason | null {
  if (typeof Worker === 'undefined') return 'no-worker'
  if (typeof navigator === 'undefined' || !navigator.locks) return 'no-web-locks'
  if (!navigator.storage?.getDirectory) return 'no-opfs'
  return null
}

function unsupported(reason: UnsupportedReason, message: string): UnsupportedDatabase {
  return { kind: 'unsupported', reason, message }
}

async function persisted(): Promise<boolean> {
  try {
    return (await navigator.storage.persisted?.()) ?? false
  } catch {
    return false
  }
}

async function requestPersistence(): Promise<boolean> {
  try {
    if (await persisted()) return true
    return (await navigator.storage.persist?.()) ?? false
  } catch {
    return false
  }
}

async function storageEstimate(): Promise<StorageEstimate | null> {
  try {
    const estimate = await navigator.storage.estimate()
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 }
  } catch {
    return null
  }
}

export * from '../types.ts'
export type * from '../data-source.ts'
export { StorageError, type StorageErrorCode, type TeamErrorReason } from '../errors.ts'
export type { LocalServices } from '../local/manifest.ts'
export type { BackupService } from '../local/backup/index.ts'
export type { PurgeResult, RetentionService } from '../local/retention.ts'
export type { DataSummary, StatsService, WorkspaceStats } from '../local/stats.ts'
export {
  BACKUP_EXTENSION,
  BACKUP_MIME,
  type BackupManifest,
  type ImportResult,
} from '../local/backup/format.ts'
