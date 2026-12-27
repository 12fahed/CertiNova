import { zipSync, type Zippable } from 'fflate'
import { SCHEMA_VERSION } from '../../schema/migrations.ts'
import type { SqlExecutor, SqlRow } from '../../sql/driver.ts'
import type { Context } from '../../sqlite/context.ts'
import { requireWorkspace } from '../../sqlite/workspaces.ts'
import { toBase64 } from './base64.ts'
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  MANIFEST_ENTRY,
  blobEntry,
  tableEntry,
  type BackupManifest,
} from './format.ts'
import {
  BACKUP_TABLES,
  IN_WORKSPACE_BATCHES,
  IN_WORKSPACE_LISTS,
  type TableSpec,
} from './tables.ts'

export interface ExportOptions {
  appName: string
  appVersion: string
}

export async function exportWorkspace(
  db: SqlExecutor,
  ctx: Context,
  workspaceId: string,
  options: ExportOptions,
): Promise<Uint8Array> {
  return db.transaction(async (tx) => {
    const workspace = await requireWorkspace(tx, workspaceId)
    const encoder = new TextEncoder()
    const files: Zippable = {}
    const counts = { blobs: 0 } as BackupManifest['counts']

    for (const table of BACKUP_TABLES) {
      const rows = await tx.all(
        `SELECT ${columnList(table)} FROM ${table.name} WHERE ${table.where} ORDER BY rowid`,
        [workspaceId],
      )
      counts[table.name] = rows.length
      files[tableEntry(table.name)] = encoder.encode(JSON.stringify(rows.map(encodeRow(table))))
    }

    const blobs = await tx.all<{ sha256: string; data: Uint8Array }>(
      `SELECT sha256, data FROM asset_blobs
       WHERE sha256 IN (SELECT sha256 FROM assets WHERE workspace_id = ?)
          OR sha256 IN (SELECT sha256 FROM recipient_photos WHERE ${IN_WORKSPACE_LISTS})
          OR sha256 IN (SELECT sha256 FROM batch_photos WHERE ${IN_WORKSPACE_BATCHES})
       ORDER BY sha256`,
      [workspaceId, workspaceId, workspaceId],
    )
    for (const blob of blobs) files[blobEntry(blob.sha256)] = [blob.data, { level: 0 }]
    counts.blobs = blobs.length

    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      app: { name: options.appName, version: options.appVersion },
      createdAt: ctx.now(),
      workspace: { id: workspace.id, name: workspace.name },
      counts,
    }
    files[MANIFEST_ENTRY] = encoder.encode(JSON.stringify(manifest, null, 2))
    return zipSync(files, { level: 6 })
  })
}

export function columnList(table: TableSpec): string {
  return table.columns.map((column) => `"${column.name}"`).join(', ')
}

/** Blobs become base64, JSON text becomes nested JSON, so the files stay readable. */
function encodeRow(table: TableSpec): (row: SqlRow) => Record<string, unknown> {
  return (row) => {
    const out: Record<string, unknown> = {}
    for (const column of table.columns) {
      const value = row[column.name] ?? null
      if (value === null) out[column.name] = null
      else if (column.type === 'blob') out[column.name] = toBase64(value as Uint8Array)
      else if (column.type === 'json') out[column.name] = JSON.parse(value as string)
      else out[column.name] = value
    }
    return out
  }
}
