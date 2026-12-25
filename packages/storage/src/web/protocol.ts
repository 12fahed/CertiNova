import type { StorageErrorCode } from '../errors.ts'

export type UnsupportedReason =
  /** No Web Workers. */
  | 'no-worker'
  /** No Web Locks API, so tabs cannot share the database safely. */
  | 'no-web-locks'
  /** No Origin Private File System. */
  | 'no-opfs'
  /** OPFS exists, but without sync access handles (older Safari, some embedded views). */
  | 'no-sync-access-handle'
  /** The browser refused storage, usually in private browsing. */
  | 'storage-blocked'
  /** The device or the browser quota is full. */
  | 'storage-full'
  /** The database was written by a newer version of the app. */
  | 'schema-too-new'
  /** Anything else: the WASM file did not load, the file is damaged, and so on. */
  | 'init-failed'

export interface WorkerOpenOptions {
  filename: string
  steal: boolean
  appVersion: string
}

export type ToWorker =
  | { type: 'open'; options: WorkerOpenOptions }
  | { type: 'call'; id: number; path: readonly [string, string, string]; args: unknown[] }
  | { type: 'close' }

export interface SerializedError {
  code: StorageErrorCode
  message: string
}

export type FromWorker =
  | { type: 'ready'; schemaVersion: number }
  | { type: 'busy' }
  | { type: 'unsupported'; reason: UnsupportedReason; message: string }
  | { type: 'result'; id: number; ok: true; value: unknown }
  | { type: 'result'; id: number; ok: false; error: SerializedError }
  | { type: 'lock-lost' }
  | { type: 'closed' }

export const LOCK_PREFIX = 'certinova:database:'
