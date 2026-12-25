import type { SqlExecutor } from '../../sql/driver.ts'
import type { Context } from '../../sqlite/context.ts'
import { exportWorkspace } from './export.ts'
import { DEFAULT_BACKUP_LIMITS, type BackupLimits, type ImportResult } from './format.ts'
import { importWorkspace } from './import.ts'

export interface BackupService {
  /** A `.certinova` file (ZIP) with one workspace. Never holds private keys. */
  exportWorkspace(workspaceId: string): Promise<Uint8Array>
  /** Checks the whole file, then adds it as a new workspace. */
  importWorkspace(file: Uint8Array | Blob): Promise<ImportResult>
}

export interface BackupOptions {
  appName?: string
  appVersion?: string
  limits?: Partial<BackupLimits>
}

export function createBackupService(
  db: SqlExecutor,
  ctx: Context,
  options: BackupOptions = {},
): BackupService {
  const limits = { ...DEFAULT_BACKUP_LIMITS, ...options.limits }
  const app = { appName: options.appName ?? 'CertiNova', appVersion: options.appVersion ?? '0.0.0' }
  return {
    exportWorkspace: (workspaceId) => exportWorkspace(db, ctx, workspaceId, app),
    async importWorkspace(file) {
      const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer())
      return importWorkspace(db, ctx, bytes, limits)
    },
  }
}
