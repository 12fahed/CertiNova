export { DATABASE_FILENAME } from './constants.ts'

export * from './types.ts'
export * from './data-source.ts'
export {
  StorageError,
  type StorageErrorCode,
  type StorageErrorOptions,
  type TeamErrorReason,
} from './errors.ts'
export {
  createWorkspaceRouter,
  type RoutedDataSource,
  type TeamDirectory,
  type WorkspaceRouterOptions,
} from './routing.ts'
export { createSignal, type Signal, type WritableSignal } from './signal.ts'
export { uuidv7, isUuid } from './ids.ts'
export type {
  SqlDriver,
  SqlExecutor,
  SqlParams,
  SqlRow,
  SqlRunResult,
  SqlValue,
} from './sql/driver.ts'
export {
  createSerializedDriver,
  type SqlConnection,
  type SyncConnection,
} from './sql/serialized.ts'
export { migrate, userVersion, type MigrateResult } from './schema/migrate.ts'
export { MIGRATIONS, SCHEMA_VERSION, type Migration } from './schema/migrations.ts'
export { createSqliteDataSource } from './sqlite/data-source.ts'
export type { ContextOptions } from './sqlite/context.ts'
export { MAX_DESIGN_VERSIONS } from './sqlite/design-versions.ts'
export { MAX_ASSET_BYTES } from './sqlite/assets.ts'
export {
  MAX_PHOTO_BYTES,
  MAX_RECIPIENT_COLUMNS,
  RECIPIENT_SOURCE_KINDS,
  photoFileKey,
} from './sqlite/recipients.ts'
export {
  createLocalServices,
  LOCAL_SERVICE_METHODS,
  type LocalServices,
  type LocalServicesOptions,
} from './local/index.ts'
export type { BackupService, BackupOptions } from './local/backup/index.ts'
export {
  BACKUP_EXTENSION,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BACKUP_MIME,
  DEFAULT_BACKUP_LIMITS,
  type BackupLimits,
  type BackupManifest,
  type ImportResult,
} from './local/backup/format.ts'
export {
  MAX_RETENTION_DAYS,
  RETENTION_SETTING,
  type PurgeResult,
  type RetentionService,
} from './local/retention.ts'
export type { DataSummary, StatsService, WorkspaceStats } from './local/stats.ts'
export { openDeviceDatabase, type DeviceDatabase } from './open.ts'
