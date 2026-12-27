import { unzipSync, type UnzipFileInfo } from 'fflate'
import { StorageError } from '../../errors.ts'
import { sha256Hex } from '../../hash.ts'
import { isUuid } from '../../ids.ts'
import { SCHEMA_VERSION } from '../../schema/migrations.ts'
import type { SqlExecutor, SqlValue } from '../../sql/driver.ts'
import { requireColumns, requireFieldMap, requireSource } from '../../sqlite/recipients.ts'
import { requireStringMap, type Context } from '../../sqlite/context.ts'
import { fromBase64 } from './base64.ts'
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  DEFAULT_BACKUP_LIMITS,
  MANIFEST_ENTRY,
  blobEntry,
  tableEntry,
  type BackupLimits,
  type BackupManifest,
  type ImportResult,
} from './format.ts'
import {
  BACKUP_TABLES,
  tablesAt,
  type ColumnSpec,
  type TableName,
  type TableSpec,
} from './tables.ts'
import { columnList } from './export.ts'

type Row = Record<string, SqlValue>
type Tables = Record<TableName, Row[]>

const MAX_TEXT_LENGTH = 10_000
const MAX_INT = Number.MAX_SAFE_INTEGER
const ENTRY_NAME = /^(manifest\.json|data\/[a-z_]+\.json|blobs\/[0-9a-f]{64})$/

function reject(message: string): never {
  throw new StorageError('backup-invalid', message)
}

export async function importWorkspace(
  db: SqlExecutor,
  ctx: Context,
  archive: Uint8Array,
  limits: BackupLimits = DEFAULT_BACKUP_LIMITS,
): Promise<ImportResult> {
  const files = unpack(archive, limits)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const readJson = (entry: string): unknown => {
    const bytes = files[entry]
    if (!bytes) reject(`Missing ${entry}`)
    try {
      return JSON.parse(decoder.decode(bytes))
    } catch {
      return reject(`${entry} is not valid JSON`)
    }
  }

  const manifest = parseManifest(readJson(MANIFEST_ENTRY))
  // Tables and columns as the backup's schema has them. Newer ones get defaults.
  const present = tablesAt(manifest.schemaVersion)
  const expected = new Set([MANIFEST_ENTRY, ...present.map((table) => tableEntry(table.name))])
  for (const name of Object.keys(files)) {
    if (!expected.has(name) && !name.startsWith('blobs/'))
      reject(`Unexpected file ${name} in backup`)
  }
  const tables = {} as Tables
  for (const table of BACKUP_TABLES) tables[table.name] = []
  for (const table of present) {
    const rows = readJson(tableEntry(table.name))
    if (!Array.isArray(rows)) reject(`${table.name} must be a list`)
    if (rows.length !== manifest.counts[table.name]) reject(`${table.name} count does not match`)
    tables[table.name] = rows.map((row) => decodeRow(table, row))
  }
  checkReferences(tables, manifest)

  const blobs = new Map<string, Uint8Array>()
  const owners = [
    ...tables.assets.map((row) => ['Asset', row] as const),
    ...tables.recipient_photos.map((row) => ['Photo', row] as const),
    ...tables.batch_photos.map((row) => ['Batch photo', row] as const),
  ]
  for (const [what, row] of owners) {
    const sha256 = row['sha256'] as string
    const bytes = files[blobEntry(sha256)]
    const label = row['id'] ?? `${row['batch_id']}/${row['file_key']}`
    if (!bytes) reject(`Missing file for ${what.toLowerCase()} ${label}`)
    if (bytes.byteLength !== row['size']) reject(`${what} ${label} has the wrong size`)
    blobs.set(sha256, bytes)
  }
  const blobEntries = Object.keys(files).filter((name) => name.startsWith('blobs/'))
  if (blobEntries.length !== blobs.size || blobs.size !== manifest.counts.blobs) {
    reject('Files do not match the assets and photos')
  }
  for (const [sha256, bytes] of blobs) {
    if ((await sha256Hex(bytes)) !== sha256) reject(`File ${sha256} is damaged`)
  }

  return db.transaction(async (tx) => {
    const remapped = await anyIdTaken(tx, tables)
    const ids = new Map<string, string>()
    const mapId = (value: SqlValue): SqlValue => {
      if (!remapped || typeof value !== 'string') return value
      let next = ids.get(value)
      if (!next) {
        next = ctx.newId()
        ids.set(value, next)
      }
      return next
    }

    await tx.exec('PRAGMA defer_foreign_keys = ON')
    for (const [sha256, bytes] of blobs) {
      await tx.run('INSERT OR IGNORE INTO asset_blobs (sha256, size, data) VALUES (?, ?, ?)', [
        sha256,
        bytes.byteLength,
        bytes,
      ])
    }
    for (const table of BACKUP_TABLES) {
      const columns = table.columns
      const sql = `INSERT INTO ${table.name} (${columnList(table)}) VALUES (${columns.map(() => '?').join(', ')})`
      const params = tables[table.name].map((row) =>
        columns.map((column) => {
          const value = row[column.name] ?? null
          return column.type === 'id' || column.type === 'ref' ? mapId(value) : value
        }),
      )
      try {
        await tx.runMany(sql, params)
      } catch (error) {
        reject(`${table.name}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    const workspaceId = mapId(manifest.workspace.id) as string
    if (remapped) {
      await tx.run(`UPDATE workspaces SET name = name || ' (imported)' WHERE id = ?`, [workspaceId])
    }
    return {
      workspaceId,
      remapped,
      counts: manifest.counts,
    }
  })
}

function unpack(archive: Uint8Array, limits: BackupLimits): Record<string, Uint8Array> {
  if (!(archive instanceof Uint8Array)) reject('Backup must be bytes')
  if (archive.byteLength > limits.maxArchiveBytes) {
    throw new StorageError('backup-too-large', 'Backup file is too large')
  }
  let entries = 0
  let total = 0
  // Declared sizes are checked before inflating. fflate never writes past the declared size.
  const filter = (file: UnzipFileInfo): boolean => {
    if (!ENTRY_NAME.test(file.name)) reject(`Unexpected file ${file.name} in backup`)
    const max = file.name.startsWith('blobs/') ? limits.maxBlobBytes : limits.maxJsonBytes
    entries++
    total += file.originalSize
    if (entries > limits.maxEntries || file.originalSize > max || total > limits.maxTotalBytes) {
      throw new StorageError('backup-too-large', 'Backup contents are too large')
    }
    return true
  }
  try {
    return unzipSync(archive, { filter })
  } catch (error) {
    if (error instanceof StorageError) throw error
    return reject('Backup is not a valid archive')
  }
}

function parseManifest(value: unknown): BackupManifest {
  if (!isObject(value) || value['format'] !== BACKUP_FORMAT) reject('Not a CertiNova backup')
  if (value['formatVersion'] !== BACKUP_FORMAT_VERSION) {
    throw new StorageError('backup-unsupported', 'This backup format version is not supported')
  }
  const schema = value['schemaVersion']
  if (!Number.isInteger(schema) || (schema as number) < 1) reject('Invalid schema version')
  if ((schema as number) > SCHEMA_VERSION) {
    throw new StorageError('backup-unsupported', 'This backup comes from a newer app version')
  }
  const workspace = value['workspace']
  if (!isObject(workspace) || !isUuid(workspace['id'])) reject('Invalid workspace in manifest')
  const counts = value['counts']
  if (!isObject(counts)) reject('Invalid counts in manifest')
  const present = tablesAt(schema as number).map((table) => table.name)
  for (const key of [...present, 'blobs']) {
    const count = counts[key]
    if (!Number.isInteger(count) || (count as number) < 0) reject(`Invalid count for ${key}`)
  }
  const filled = { ...counts }
  for (const table of BACKUP_TABLES) filled[table.name] ??= 0
  return { ...value, counts: filled } as unknown as BackupManifest
}

/** `table` has the backup's columns. Columns added later get their fallback. */
function decodeRow(table: TableSpec, value: unknown): Row {
  if (!isObject(value)) reject(`${table.name} has a row that is not an object`)
  const names = new Set(table.columns.map((column) => column.name))
  for (const key of Object.keys(value)) {
    if (!names.has(key)) reject(`${table.name} has an unknown column ${key}`)
  }
  const row: Row = {}
  const full = BACKUP_TABLES.find((spec) => spec.name === table.name)!
  for (const column of full.columns) {
    row[column.name] = names.has(column.name)
      ? decodeValue(table, column, value[column.name])
      : (column.fallback ?? null)
  }
  if (table.name === 'recipient_photos' || table.name === 'batch_photos') checkPhoto(table, row)
  return row
}

function checkPhoto(table: TableSpec, row: Row): void {
  const label = `${table.name} row ${row['id'] ?? `${row['batch_id']}/${row['file_key']}`}`
  const mime = row['mime'] as string
  if (!row['file_key'] || !row['file_name'] || !/^image\/[\w.+-]+$/.test(mime)) {
    reject(`${label} is invalid`)
  }
  if (!row['width'] || !row['height']) reject(`${label} has no size`)
}

function decodeValue(table: TableSpec, column: ColumnSpec, value: unknown): SqlValue {
  const where = `${table.name}.${column.name}`
  if (value === null || value === undefined) {
    if (column.nullable) return null
    return reject(`${where} is missing`)
  }
  switch (column.type) {
    case 'id':
    case 'ref':
      if (!isUuid(value)) reject(`${where} is not a valid ID`)
      return value
    case 'text':
      if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) reject(`${where} is invalid`)
      return value
    case 'sha256':
      if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) reject(`${where} is invalid`)
      return value
    case 'int':
      if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_INT) {
        reject(`${where} is not a valid number`)
      }
      return value as number
    case 'blob':
      if (typeof value !== 'string') return reject(`${where} is invalid`)
      try {
        return fromBase64(value)
      } catch {
        return reject(`${where} is not valid base64`)
      }
    case 'json':
      try {
        if (column.name === 'values') requireStringMap(value)
        if (column.name === 'columns') requireColumns(value)
        if (column.name === 'field_map') return JSON.stringify(requireFieldMap(value))
        if (column.name === 'source') return JSON.stringify(requireSource(value))
      } catch {
        reject(`${where} is invalid`)
      }
      return JSON.stringify(value)
  }
}

function checkReferences(tables: Tables, manifest: BackupManifest): void {
  const workspaces = tables.workspaces
  if (workspaces.length !== 1 || workspaces[0]?.['id'] !== manifest.workspace.id) {
    reject('Backup must hold exactly the workspace in its manifest')
  }
  const known = new Map<TableName, Set<SqlValue>>()
  const all = new Set<SqlValue>()
  for (const table of BACKUP_TABLES) {
    const ids = new Set<SqlValue>()
    if (table.columns[0]?.type === 'id') {
      for (const row of tables[table.name]) {
        if (all.has(row['id'] ?? null)) reject(`Duplicate ID ${row['id']}`)
        ids.add(row['id'] ?? null)
        all.add(row['id'] ?? null)
      }
    }
    known.set(table.name, ids)
  }
  for (const table of BACKUP_TABLES) {
    for (const column of table.columns) {
      if (column.type !== 'ref' || !column.refs) continue
      const targets = known.get(column.refs)
      for (const row of tables[table.name]) {
        const value = row[column.name] ?? null
        if (value !== null && !targets?.has(value)) {
          reject(`${table.name}.${column.name} points outside the backup`)
        }
      }
    }
  }
}

async function anyIdTaken(tx: SqlExecutor, tables: Tables): Promise<boolean> {
  for (const table of BACKUP_TABLES) {
    if (table.columns[0]?.type !== 'id') continue
    const ids = tables[table.name].map((row) => row['id'] ?? null)
    for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500)
      const hit = await tx.get(
        `SELECT 1 AS hit FROM ${table.name} WHERE id IN (${part.map(() => '?').join(', ')}) LIMIT 1`,
        part,
      )
      if (hit) return true
    }
  }
  return false
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
