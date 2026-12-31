import { StorageError, openDeviceDatabase } from '@certinova/storage'
import { openTauriDriver } from '@certinova/storage/tauri'
import type { OpenResult } from '@certinova/storage/web'
import type { Invoke } from './ipc.ts'

/**
 * Opens certinova.sqlite3 in the app data folder through the Rust side. The window is the only
 * user (one app instance), so there is no other tab to wait for or take over.
 */
export async function openDesktopDatabase(invoke: Invoke, appVersion: string): Promise<OpenResult> {
  try {
    const driver = await openTauriDriver(invoke)
    const device = await openDeviceDatabase(driver, { backup: { appVersion } }).catch(
      async (error: unknown) => {
        await driver.close().catch(() => undefined)
        throw error
      },
    )
    return {
      kind: 'ready',
      data: device.data,
      local: device.local,
      // A normal file on disk: nothing evicts it.
      persisted: true,
      schemaVersion: device.migration.to,
      onLockLost: () => () => undefined,
      requestPersistence: async () => true,
      storageEstimate: async () => null,
      close: () => driver.close(),
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const tooNew = error instanceof StorageError && error.code === 'schema-too-new'
    return { kind: 'unsupported', reason: tooNew ? 'schema-too-new' : 'init-failed', message }
  }
}
