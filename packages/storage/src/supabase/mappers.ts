import { StorageError } from '../errors.ts'
import type {
  Asset,
  AssetKind,
  Batch,
  BatchKind,
  BatchPhoto,
  BatchRow,
  BatchStatus,
  Design,
  DesignDocument,
  DesignVersion,
  DesignVersionReason,
  DesignVersionSummary,
  Folder,
  JsonValue,
  Project,
  RecipientFieldMap,
  RecipientList,
  RecipientListSource,
  RecipientPhoto,
  RecipientRow,
  RecipientValues,
  Setting,
  TeamRole,
  Timestamp,
} from '../types.ts'
import { optionalBytes } from './bytea.ts'
import type { Tables } from './database.types.ts'

// snake_case rows from PostgREST → the storage package's domain types.

export const TEAM_ROLES: readonly TeamRole[] = ['owner', 'admin', 'editor', 'viewer']
const ASSET_KINDS: readonly AssetKind[] = ['template', 'image', 'font']
const VERSION_REASONS: readonly DesignVersionReason[] = ['manual', 'issue', 'restore']
const BATCH_KINDS: readonly BatchKind[] = ['plain', 'sample', 'verifiable']
const BATCH_STATUSES: readonly BatchStatus[] = ['draft', 'issuing', 'issued', 'failed', 'cancelled']

/** Narrows a text column with a CHECK constraint to its union type. */
export function narrow<T extends string>(value: string, allowed: readonly T[], what: string): T {
  if (!allowed.includes(value as T)) {
    throw new StorageError('internal', `Unexpected ${what} from the server: ${value}`)
  }
  return value as T
}

export function time(value: string): Timestamp {
  const ms = Date.parse(value)
  if (Number.isNaN(ms)) throw new StorageError('internal', `Unexpected time from the server`)
  return ms
}

export function optionalTime(value: string | null): Timestamp | null {
  return value === null ? null : time(value)
}

export function toRole(value: string): TeamRole {
  return narrow(value, TEAM_ROLES, 'role')
}

export function toFolder(row: Tables<'folders'>): Folder {
  return {
    id: row.id,
    workspaceId: row.team_id,
    parentId: row.parent_id,
    name: row.name,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
  }
}

export function toProject(row: Tables<'projects'>): Project {
  return {
    id: row.id,
    workspaceId: row.team_id,
    folderId: row.folder_id,
    name: row.name,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
  }
}

export function toDesign(row: Tables<'designs'>): Design {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    document: row.document as DesignDocument,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
  }
}

export type VersionSummaryRow = Pick<
  Tables<'design_versions'>,
  'id' | 'design_id' | 'number' | 'reason' | 'label' | 'created_at'
>

export function toVersionSummary(row: VersionSummaryRow, pinned: boolean): DesignVersionSummary {
  return {
    id: row.id,
    designId: row.design_id,
    number: row.number,
    reason: narrow(row.reason, VERSION_REASONS, 'version reason'),
    label: row.label,
    createdAt: time(row.created_at),
    pinned,
  }
}

export function toVersion(row: Tables<'design_versions'>, pinned: boolean): DesignVersion {
  return { ...toVersionSummary(row, pinned), document: row.document as DesignDocument }
}

export function toAsset(row: Tables<'assets'>): Asset {
  return {
    id: row.id,
    workspaceId: row.team_id,
    kind: narrow(row.kind, ASSET_KINDS, 'asset kind'),
    name: row.name,
    mime: row.mime,
    size: row.size,
    sha256: row.sha256,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
  }
}

export function toList(row: Tables<'recipient_lists'>): RecipientList {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    columns: row.columns as string[],
    fieldMap: row.field_map as RecipientFieldMap,
    source: (row.source ?? null) as RecipientListSource | null,
    rowCount: row.row_count,
    photoCount: row.photo_count,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
    purgedAt: optionalTime(row.purged_at),
  }
}

export function toRecipientRow(row: Tables<'recipient_rows'>): RecipientRow {
  return {
    id: row.id,
    listId: row.list_id,
    position: row.position,
    values: row.values as RecipientValues,
  }
}

export function toPhoto(row: Tables<'recipient_photos'>): RecipientPhoto {
  return {
    id: row.id,
    listId: row.list_id,
    fileKey: row.file_key,
    fileName: row.file_name,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
    createdAt: time(row.created_at),
  }
}

export function toBatch(row: Tables<'batches'>): Batch {
  return {
    id: row.id,
    projectId: row.project_id,
    designId: row.design_id,
    designVersionId: row.design_version_id,
    recipientListId: row.recipient_list_id,
    keyId: row.key_id,
    kind: narrow(row.kind, BATCH_KINDS, 'batch kind'),
    status: narrow(row.status, BATCH_STATUSES, 'batch status'),
    rowCount: row.row_count,
    createdAt: time(row.created_at),
    updatedAt: time(row.updated_at),
    purgedAt: optionalTime(row.purged_at),
    options: (row.options ?? null) as JsonValue | null,
  }
}

export function toBatchRow(row: Tables<'batch_rows'>): BatchRow {
  return {
    id: row.id,
    batchId: row.batch_id,
    position: row.position,
    values: row.values as RecipientValues,
    record: optionalBytes(row.record),
    signature: optionalBytes(row.signature),
  }
}

export function toBatchPhoto(row: Tables<'batch_photos'>): BatchPhoto {
  return {
    batchId: row.batch_id,
    fileKey: row.file_key,
    fileName: row.file_name,
    mime: row.mime,
    size: row.size,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
  }
}

export function toSetting(row: Tables<'settings'>): Setting {
  return {
    workspaceId: row.team_id,
    key: row.key,
    value: row.value as JsonValue,
    updatedAt: time(row.updated_at),
  }
}
