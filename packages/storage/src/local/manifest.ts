import type { BackupService } from './backup/index.ts'
import type { RetentionService } from './retention.ts'
import type { StatsService } from './stats.ts'

/** Services that exist only for data on this device. */
export interface LocalServices {
  backup: BackupService
  retention: RetentionService
  stats: StatsService
}

export const LOCAL_SERVICE_METHODS = {
  backup: ['exportWorkspace', 'importWorkspace'],
  retention: ['getDays', 'setDays', 'purge'],
  stats: ['summary'],
} as const satisfies { [K in keyof LocalServices]: readonly (keyof LocalServices[K])[] }
