import type { TableName } from './tables.ts'

export const BACKUP_FORMAT = 'certinova-backup'
export const BACKUP_FORMAT_VERSION = 1
export const BACKUP_EXTENSION = '.certinova'
export const BACKUP_MIME = 'application/vnd.certinova.backup+zip'

export interface BackupManifest {
  format: typeof BACKUP_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  schemaVersion: number
  app: { name: string; version: string }
  createdAt: number
  workspace: { id: string; name: string }
  /** Rows per table, plus `blobs` for the number of asset and photo files. */
  counts: Record<TableName | 'blobs', number>
}

export interface BackupLimits {
  maxArchiveBytes: number
  maxEntries: number
  /** Sum of all uncompressed entries. */
  maxTotalBytes: number
  maxJsonBytes: number
  maxBlobBytes: number
}

export const DEFAULT_BACKUP_LIMITS: BackupLimits = {
  maxArchiveBytes: 1024 * 1024 * 1024,
  maxEntries: 100_000,
  maxTotalBytes: 2 * 1024 * 1024 * 1024,
  maxJsonBytes: 512 * 1024 * 1024,
  maxBlobBytes: 50 * 1024 * 1024,
}

export const MANIFEST_ENTRY = 'manifest.json'
export const tableEntry = (table: TableName): string => `data/${table}.json`
export const blobEntry = (sha256: string): string => `blobs/${sha256}`

export interface ImportResult {
  workspaceId: string
  /** True when IDs were taken already, so every row got a new ID. */
  remapped: boolean
  counts: BackupManifest['counts']
}
