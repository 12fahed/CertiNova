import { StorageError, type StorageErrorCode } from '../errors.ts'
import type { SqlDriver } from '../sql/driver.ts'
import { createSerializedDriver, type SqlConnection } from '../sql/serialized.ts'
import { decodeChanges, decodeRows, encodeRequest, Op } from './wire.ts'

/** `invoke` from `@tauri-apps/api/core`, passed in so this package does not depend on Tauri. */
export type TauriInvoke = (
  command: string,
  args?: Record<string, unknown> | Uint8Array,
  options?: { headers: Record<string, string> },
) => Promise<unknown>

/** What the Rust commands reject with (src-tauri/src/error.rs). */
interface CommandError {
  code: string
  message: string
}

const CODES: Readonly<Record<string, StorageErrorCode>> = {
  closed: 'closed',
  invalid: 'invalid',
}

/** Maps a command's rejection to a StorageError, as the worker does on the web. */
export function toStorageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error
  const failure = error as Partial<CommandError> | null
  if (failure && typeof failure === 'object' && typeof failure.message === 'string') {
    return new StorageError(CODES[failure.code ?? ''] ?? 'internal', failure.message)
  }
  return new StorageError('internal', error instanceof Error ? error.message : String(error))
}

function bytesOf(answer: unknown): Uint8Array {
  if (answer instanceof ArrayBuffer) return new Uint8Array(answer)
  if (answer instanceof Uint8Array) return answer
  if (Array.isArray(answer)) return Uint8Array.from(answer as number[])
  throw new StorageError('internal', 'The database answered in an unknown format')
}

/**
 * The connection the Rust side holds, behind the `sql` command. One call is in flight at a
 * time, so statements reach SQLite in the order they were made.
 */
export function tauriConnection(invoke: TauriInvoke): SqlConnection {
  let tail: Promise<unknown> = Promise.resolve()

  function call(request: Uint8Array): Promise<Uint8Array> {
    const answer = tail
      .then(() => invoke('sql', request))
      .then(bytesOf, (error: unknown) => {
        throw toStorageError(error)
      })
    tail = answer.catch(() => undefined)
    return answer
  }

  return {
    all: async (sql, params) => decodeRows(await call(encodeRequest(Op.all, sql, params))),
    run: async (sql, params) => ({
      changes: decodeChanges(await call(encodeRequest(Op.run, sql, params))),
    }),
    runMany: async (sql, paramsList) =>
      paramsList.length === 0
        ? 0
        : decodeChanges(await call(encodeRequest(Op.runMany, sql, paramsList))),
    exec: async (sql) => {
      await call(encodeRequest(Op.exec, sql))
    },
    close: async () => {
      await tail
      await invoke('sql_close').catch((error: unknown) => {
        throw toStorageError(error)
      })
    },
  }
}

/**
 * Opens the app's database file through the Rust side and returns the async driver, with
 * transactions and savepoints kept apart from other callers like every other driver.
 */
export async function openTauriDriver(invoke: TauriInvoke): Promise<SqlDriver> {
  await invoke('sql_open').catch((error: unknown) => {
    throw toStorageError(error)
  })
  return createSerializedDriver(tauriConnection(invoke))
}
