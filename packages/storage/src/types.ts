export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** Epoch milliseconds. */
export type Timestamp = number

export interface Workspace {
  id: string
  name: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface Folder {
  id: string
  workspaceId: string
  parentId: string | null
  name: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface Project {
  id: string
  workspaceId: string
  folderId: string | null
  name: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

/** The design format comes in P4. Until then it is any JSON value. */
export type DesignDocument = JsonValue

export interface Design {
  id: string
  projectId: string
  name: string
  document: DesignDocument
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type DesignVersionReason = 'manual' | 'issue' | 'restore'

export interface DesignVersionSummary {
  id: string
  designId: string
  /** Counts up from 1 for each design. */
  number: number
  reason: DesignVersionReason
  label: string | null
  createdAt: Timestamp
  /** A batch uses this version, so pruning keeps it. */
  pinned: boolean
}

export interface DesignVersion extends DesignVersionSummary {
  document: DesignDocument
}

export type AssetKind = 'template' | 'image' | 'font'

export interface Asset {
  id: string
  workspaceId: string
  kind: AssetKind
  name: string
  mime: string
  size: number
  sha256: string
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type RecipientValues = Record<string, string>

export interface RecipientList {
  id: string
  projectId: string
  name: string
  columns: string[]
  rowCount: number
  createdAt: Timestamp
  updatedAt: Timestamp
  /** Set when the retention rule removed the rows. */
  purgedAt: Timestamp | null
}

export interface RecipientRow {
  id: string
  listId: string
  position: number
  values: RecipientValues
}

export type BatchKind = 'plain' | 'sample' | 'verifiable'
export type BatchStatus = 'draft' | 'issuing' | 'issued' | 'failed' | 'cancelled'

export interface Batch {
  id: string
  projectId: string
  designId: string | null
  designVersionId: string | null
  recipientListId: string | null
  keyId: string | null
  kind: BatchKind
  status: BatchStatus
  /** Kept after the rows are purged. */
  rowCount: number
  createdAt: Timestamp
  updatedAt: Timestamp
  /** Set when the retention rule removed the rows. */
  purgedAt: Timestamp | null
}

export interface BatchRow {
  id: string
  batchId: string
  position: number
  values: RecipientValues
  record: Uint8Array | null
  signature: Uint8Array | null
}

export interface BatchRowInput {
  values: RecipientValues
  record?: Uint8Array | null
  signature?: Uint8Array | null
}

/** Public keys only. Private keys never enter this database. */
export interface PublicKey {
  id: string
  workspaceId: string
  label: string
  algorithm: string
  publicKey: Uint8Array
  createdAt: Timestamp
}

export interface Setting {
  workspaceId: string | null
  key: string
  value: JsonValue
  updatedAt: Timestamp
}

export interface OutboxEvent {
  id: string
  kind: string
  payload: JsonValue
  createdAt: Timestamp
  attempts: number
  nextAttemptAt: Timestamp
}

export interface Page {
  offset?: number
  limit?: number
}
