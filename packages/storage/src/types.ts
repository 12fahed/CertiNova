export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** Epoch milliseconds. */
export type Timestamp = number

/** `personal`: SQLite on the device. `team`: Supabase, shared with the team's members. */
export type WorkspaceKind = 'personal' | 'team'

export type TeamRole = 'owner' | 'admin' | 'editor' | 'viewer'

export interface Workspace {
  id: string
  name: string
  createdAt: Timestamp
  updatedAt: Timestamp
  /** Set by the workspace router. The device database leaves it out: personal. */
  kind?: WorkspaceKind
  /** The signed-in user's role, for team workspaces. */
  role?: TeamRole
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

/** Column name → design field key, or `null` for "not on the design". */
export type RecipientFieldMap = Record<string, string | null>

export type RecipientSourceKind = 'csv' | 'xlsx' | 'paste' | 'sheet' | 'manual'

/** Where the rows came from, e.g. "312 rows from participants.xlsx". */
export interface RecipientListSource {
  kind: RecipientSourceKind
  /** File name. */
  name?: string
  sheet?: string
  /** Shared spreadsheet link (http or https). */
  url?: string
}

export interface RecipientList {
  id: string
  projectId: string
  name: string
  columns: string[]
  fieldMap: RecipientFieldMap
  source: RecipientListSource | null
  rowCount: number
  photoCount: number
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

/** A photo for a list, matched to rows by file name. Bytes come from `photoBytes`. */
export interface RecipientPhoto {
  id: string
  listId: string
  /** Normalised file name rows match on: see `photoFileKey()`. Unique per list. */
  fileKey: string
  /** File name as given. */
  fileName: string
  mime: string
  size: number
  width: number
  height: number
  sha256: string
  /** When these bytes were stored under this key. */
  createdAt: Timestamp
}

export interface RecipientPhotoInput {
  fileName: string
  mime: string
  bytes: Uint8Array
  width: number
  height: number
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
  /** How the app drew the batch. Opaque to storage. */
  options: JsonValue | null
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

/**
 * A photo a batch's rows were drawn with. The batch keeps a reference to the bytes, so it can be
 * drawn again after the list's photo is replaced or deleted. Bytes come from `photoBytes`.
 */
export interface BatchPhoto {
  batchId: string
  /** Normalised file name, as on the list photo: see `photoFileKey()`. Unique per batch. */
  fileKey: string
  fileName: string
  mime: string
  size: number
  width: number
  height: number
  sha256: string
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

/** This install's usage state (ADR 019). Lives only on the device. */
export interface UsageInstall {
  /** Random UUID made on first run. Not tied to an account, a team or the hardware. */
  installId: string
  createdAt: Timestamp
  /** When the usage notice was first on screen. Nothing is sent before. */
  noticeShownAt: Timestamp | null
  noticeDismissedAt: Timestamp | null
  /** UTC day (`YYYY-MM-DD`) of the last `app_opened` event. */
  openedDay: string | null
}

export interface Page {
  offset?: number
  limit?: number
}
