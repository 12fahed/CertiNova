import type { SqlExecutor } from '../sql/driver.ts'
import { createContext, type ContextOptions } from '../sqlite/context.ts'
import { createBackupService, type BackupOptions } from './backup/index.ts'
import type { LocalServices } from './manifest.ts'
import { createRetentionService } from './retention.ts'
import { createStatsService } from './stats.ts'

export { LOCAL_SERVICE_METHODS, type LocalServices } from './manifest.ts'

export interface LocalServicesOptions extends ContextOptions {
  backup?: BackupOptions
}

export function createLocalServices(
  db: SqlExecutor,
  options: LocalServicesOptions = {},
): LocalServices {
  const ctx = createContext(options)
  return {
    backup: createBackupService(db, ctx, options.backup),
    retention: createRetentionService(db, ctx),
    stats: createStatsService(db),
  }
}
