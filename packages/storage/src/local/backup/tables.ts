export type ColumnType = 'id' | 'ref' | 'text' | 'int' | 'blob' | 'json' | 'sha256'

export interface ColumnSpec {
  name: string
  type: ColumnType
  nullable?: boolean
  /** For `ref`: the table whose `id` this column points to. */
  refs?: TableName
  /** Schema version that added the column. Older backups get `fallback`. */
  since?: number
  /** Stored value for backups older than `since`. */
  fallback?: string | null
}

export interface TableSpec {
  name: TableName
  columns: readonly ColumnSpec[]
  /** Selects the workspace's rows. One `?` for the workspace ID. */
  where: string
  /** Schema version that added the table. Older backups have no rows for it. */
  since?: number
}

export type TableName =
  | 'workspaces'
  | 'folders'
  | 'projects'
  | 'designs'
  | 'design_versions'
  | 'assets'
  | 'keys'
  | 'recipient_lists'
  | 'recipient_rows'
  | 'recipient_photos'
  | 'batches'
  | 'batch_rows'
  | 'batch_photos'
  | 'settings'

const id: ColumnSpec = { name: 'id', type: 'id' }
const createdAt: ColumnSpec = { name: 'created_at', type: 'int' }
const updatedAt: ColumnSpec = { name: 'updated_at', type: 'int' }
const workspaceRef: ColumnSpec = { name: 'workspace_id', type: 'ref', refs: 'workspaces' }
const projectRef: ColumnSpec = { name: 'project_id', type: 'ref', refs: 'projects' }
const name: ColumnSpec = { name: 'name', type: 'text' }

const inWorkspace = 'workspace_id = ?'
const inProjects = 'project_id IN (SELECT id FROM projects WHERE workspace_id = ?)'
/** Selects rows of the workspace's recipient lists. One `?` for the workspace ID. */
export const IN_WORKSPACE_LISTS = `list_id IN (SELECT recipient_lists.id FROM recipient_lists
  JOIN projects ON projects.id = recipient_lists.project_id WHERE projects.workspace_id = ?)`

/** Selects rows of the workspace's batches. One `?` for the workspace ID. */
export const IN_WORKSPACE_BATCHES = `batch_id IN (SELECT batches.id FROM batches
  JOIN projects ON projects.id = batches.project_id WHERE projects.workspace_id = ?)`

/** Every table in a backup, in insert order. Global tables (outbox, global settings) stay out. */
export const BACKUP_TABLES: readonly TableSpec[] = [
  { name: 'workspaces', columns: [id, name, createdAt, updatedAt], where: 'id = ?' },
  {
    name: 'folders',
    columns: [
      id,
      workspaceRef,
      { name: 'parent_id', type: 'ref', refs: 'folders', nullable: true },
      name,
      createdAt,
      updatedAt,
    ],
    where: inWorkspace,
  },
  {
    name: 'projects',
    columns: [
      id,
      workspaceRef,
      { name: 'folder_id', type: 'ref', refs: 'folders', nullable: true },
      name,
      createdAt,
      updatedAt,
    ],
    where: inWorkspace,
  },
  {
    name: 'designs',
    columns: [id, projectRef, name, { name: 'document', type: 'json' }, createdAt, updatedAt],
    where: inProjects,
  },
  {
    name: 'design_versions',
    columns: [
      id,
      { name: 'design_id', type: 'ref', refs: 'designs' },
      { name: 'number', type: 'int' },
      { name: 'reason', type: 'text' },
      { name: 'label', type: 'text', nullable: true },
      { name: 'document', type: 'json' },
      createdAt,
    ],
    where: `design_id IN (SELECT designs.id FROM designs JOIN projects ON projects.id = designs.project_id
      WHERE projects.workspace_id = ?)`,
  },
  {
    name: 'assets',
    columns: [
      id,
      workspaceRef,
      { name: 'kind', type: 'text' },
      name,
      { name: 'mime', type: 'text' },
      { name: 'size', type: 'int' },
      { name: 'sha256', type: 'sha256' },
      createdAt,
      updatedAt,
    ],
    where: inWorkspace,
  },
  {
    name: 'keys',
    columns: [
      id,
      workspaceRef,
      { name: 'label', type: 'text' },
      { name: 'algorithm', type: 'text' },
      { name: 'public_key', type: 'blob' },
      createdAt,
    ],
    where: inWorkspace,
  },
  {
    name: 'recipient_lists',
    columns: [
      id,
      projectRef,
      name,
      { name: 'columns', type: 'json' },
      createdAt,
      updatedAt,
      { name: 'purged_at', type: 'int', nullable: true },
      { name: 'field_map', type: 'json', since: 2, fallback: '{}' },
      { name: 'source', type: 'json', nullable: true, since: 2, fallback: null },
    ],
    where: inProjects,
  },
  {
    name: 'recipient_rows',
    columns: [
      id,
      { name: 'list_id', type: 'ref', refs: 'recipient_lists' },
      { name: 'position', type: 'int' },
      { name: 'values', type: 'json' },
    ],
    where: IN_WORKSPACE_LISTS,
  },
  {
    name: 'recipient_photos',
    since: 2,
    columns: [
      id,
      { name: 'list_id', type: 'ref', refs: 'recipient_lists' },
      { name: 'file_key', type: 'text' },
      { name: 'file_name', type: 'text' },
      { name: 'mime', type: 'text' },
      { name: 'size', type: 'int' },
      { name: 'width', type: 'int' },
      { name: 'height', type: 'int' },
      { name: 'sha256', type: 'sha256' },
      createdAt,
    ],
    where: IN_WORKSPACE_LISTS,
  },
  {
    name: 'batches',
    columns: [
      id,
      projectRef,
      { name: 'design_id', type: 'ref', refs: 'designs', nullable: true },
      { name: 'design_version_id', type: 'ref', refs: 'design_versions', nullable: true },
      { name: 'recipient_list_id', type: 'ref', refs: 'recipient_lists', nullable: true },
      { name: 'key_id', type: 'ref', refs: 'keys', nullable: true },
      { name: 'kind', type: 'text' },
      { name: 'status', type: 'text' },
      { name: 'row_count', type: 'int' },
      createdAt,
      updatedAt,
      { name: 'purged_at', type: 'int', nullable: true },
      { name: 'options', type: 'json', nullable: true, since: 3, fallback: null },
    ],
    where: inProjects,
  },
  {
    name: 'batch_rows',
    columns: [
      id,
      { name: 'batch_id', type: 'ref', refs: 'batches' },
      { name: 'position', type: 'int' },
      { name: 'values', type: 'json' },
      { name: 'record', type: 'blob', nullable: true },
      { name: 'signature', type: 'blob', nullable: true },
    ],
    where: IN_WORKSPACE_BATCHES,
  },
  {
    name: 'batch_photos',
    since: 3,
    columns: [
      { name: 'batch_id', type: 'ref', refs: 'batches' },
      { name: 'file_key', type: 'text' },
      { name: 'file_name', type: 'text' },
      { name: 'mime', type: 'text' },
      { name: 'size', type: 'int' },
      { name: 'width', type: 'int' },
      { name: 'height', type: 'int' },
      { name: 'sha256', type: 'sha256' },
    ],
    where: IN_WORKSPACE_BATCHES,
  },
  {
    name: 'settings',
    columns: [
      workspaceRef,
      { name: 'key', type: 'text' },
      { name: 'value', type: 'json' },
      updatedAt,
    ],
    where: inWorkspace,
  },
]

/** Tables and columns as a backup of `schemaVersion` has them. */
export function tablesAt(schemaVersion: number): TableSpec[] {
  return BACKUP_TABLES.filter((table) => (table.since ?? 1) <= schemaVersion).map((table) => ({
    ...table,
    columns: table.columns.filter((column) => (column.since ?? 1) <= schemaVersion),
  }))
}
