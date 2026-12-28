import type {
  Asset,
  AssetKind,
  Batch,
  BatchKind,
  BatchPhoto,
  BatchRow,
  BatchRowInput,
  BatchStatus,
  Design,
  DesignDocument,
  DesignVersion,
  DesignVersionSummary,
  Folder,
  JsonValue,
  OutboxEvent,
  Page,
  Project,
  PublicKey,
  RecipientFieldMap,
  RecipientList,
  RecipientListSource,
  RecipientPhoto,
  RecipientPhotoInput,
  RecipientRow,
  RecipientValues,
  Setting,
  UsageInstall,
  Workspace,
} from './types.ts'

// Backend-agnostic: the device (SQLite) adapter implements all of it, the team (Supabase) adapter
// the workspace content (`WorkspaceContent`).
// Every method is async and takes and returns plain, structured-clone-safe objects.

export interface WorkspacesRepository {
  list(): Promise<Workspace[]>
  get(id: string): Promise<Workspace | null>
  create(input: { name: string }): Promise<Workspace>
  rename(id: string, name: string): Promise<Workspace>
  /** Deletes the workspace and everything in it. */
  delete(id: string): Promise<void>
}

export interface FoldersRepository {
  list(workspaceId: string): Promise<Folder[]>
  get(id: string): Promise<Folder | null>
  create(input: { workspaceId: string; name: string; parentId?: string | null }): Promise<Folder>
  /** `parentId: null` moves the folder to the top level. Moving into its own subtree fails. */
  update(id: string, patch: { name?: string; parentId?: string | null }): Promise<Folder>
  /** Deletes the folder, its subfolders and their projects. */
  delete(id: string): Promise<void>
}

export interface ProjectsRepository {
  /** `folderId`: leave out for all projects, `null` for top-level projects only. */
  list(workspaceId: string, filter?: { folderId?: string | null }): Promise<Project[]>
  get(id: string): Promise<Project | null>
  create(input: { workspaceId: string; name: string; folderId?: string | null }): Promise<Project>
  update(id: string, patch: { name?: string; folderId?: string | null }): Promise<Project>
  delete(id: string): Promise<void>
}

export interface DesignsRepository {
  list(projectId: string): Promise<Design[]>
  get(id: string): Promise<Design | null>
  create(input: { projectId: string; name: string; document: DesignDocument }): Promise<Design>
  update(id: string, patch: { name?: string; document?: DesignDocument }): Promise<Design>
  delete(id: string): Promise<void>
}

export interface DesignVersionsRepository {
  /** Newest first, without documents. */
  list(designId: string): Promise<DesignVersionSummary[]>
  get(id: string): Promise<DesignVersion | null>
  /** "Save version": snapshots the current document. */
  save(designId: string, input?: { label?: string | null }): Promise<DesignVersionSummary>
  /** Snapshots the current document, then replaces it with the version's document. */
  restore(versionId: string): Promise<Design>
  rename(versionId: string, label: string | null): Promise<DesignVersionSummary>
  delete(versionId: string): Promise<void>
}

export interface AssetsRepository {
  list(workspaceId: string, filter?: { kind?: AssetKind }): Promise<Asset[]>
  get(id: string): Promise<Asset | null>
  /** Same bytes are stored once (by SHA-256), across all workspaces. */
  create(input: {
    workspaceId: string
    kind: AssetKind
    name: string
    mime: string
    bytes: Uint8Array
  }): Promise<Asset>
  bytes(id: string): Promise<Uint8Array>
  rename(id: string, name: string): Promise<Asset>
  delete(id: string): Promise<void>
}

export interface RecipientsRepository {
  lists(projectId: string): Promise<RecipientList[]>
  getList(id: string): Promise<RecipientList | null>
  /** Inserts all rows in one transaction. */
  createList(input: {
    projectId: string
    name: string
    columns: string[]
    rows?: RecipientValues[]
    fieldMap?: RecipientFieldMap
    source?: RecipientListSource | null
  }): Promise<RecipientList>
  /** `fieldMap` replaces the whole map. `source: null` clears it. */
  updateList(
    id: string,
    patch: {
      name?: string
      columns?: string[]
      fieldMap?: RecipientFieldMap
      source?: RecipientListSource | null
    },
  ): Promise<RecipientList>
  /** Deletes the list with its rows and photos. */
  deleteList(id: string): Promise<void>
  rows(listId: string, page?: Page): Promise<RecipientRow[]>
  /** Replaces all rows of the list in one transaction. */
  replaceRows(listId: string, rows: RecipientValues[]): Promise<RecipientList>
  appendRows(listId: string, rows: RecipientValues[]): Promise<RecipientList>
  updateRow(rowId: string, values: RecipientValues): Promise<RecipientRow>
  deleteRows(rowIds: string[]): Promise<void>
  /** Ordered by file key, without bytes. */
  photos(listId: string): Promise<RecipientPhoto[]>
  /**
   * Adds or replaces photos by file key, in one transaction. Returns one photo per input, in
   * order. When two inputs share a key, the last one wins.
   */
  putPhotos(listId: string, photos: RecipientPhotoInput[]): Promise<RecipientPhoto[]>
  photoBytes(photoId: string): Promise<Uint8Array>
  deletePhotos(photoIds: string[]): Promise<void>
  /** Looks up file names (normalised with `photoFileKey()`). One result per key, in order. */
  photosByKeys(listId: string, keys: string[]): Promise<(RecipientPhoto | null)[]>
}

export interface BatchesRepository {
  /** Newest first. */
  list(projectId: string): Promise<Batch[]>
  get(id: string): Promise<Batch | null>
  /**
   * Creates the batch. With `designId`, it links the batch to the design's newest version when
   * that version holds the current document, or else snapshots the design (reason `issue`), in
   * the same transaction.
   */
  create(input: {
    projectId: string
    kind: BatchKind
    status?: BatchStatus
    designId?: string | null
    recipientListId?: string | null
    keyId?: string | null
    rows?: BatchRowInput[]
    /** Recipient photos the rows use. The batch keeps a reference to each: see `photos`. */
    photoIds?: string[]
    /** Stored as JSON and returned as `Batch.options`. */
    options?: JsonValue | null
  }): Promise<Batch>
  /** `photoIds` as in `create`. A file key the batch already holds keeps its first photo. */
  addRows(batchId: string, rows: BatchRowInput[], photoIds?: string[]): Promise<Batch>
  setStatus(batchId: string, status: BatchStatus): Promise<Batch>
  rows(batchId: string, page?: Page): Promise<BatchRow[]>
  /** The photos the batch keeps, ordered by file key, without bytes. */
  photos(batchId: string): Promise<BatchPhoto[]>
  photoBytes(batchId: string, fileKey: string): Promise<Uint8Array>
  /** Deletes the batch with its rows and photo references, and frees bytes nothing else uses. */
  delete(id: string): Promise<void>
}

export interface KeysRepository {
  list(workspaceId: string): Promise<PublicKey[]>
  get(id: string): Promise<PublicKey | null>
  create(input: {
    workspaceId: string
    label: string
    publicKey: Uint8Array
    algorithm?: string
  }): Promise<PublicKey>
  rename(id: string, label: string): Promise<PublicKey>
  delete(id: string): Promise<void>
}

/** `workspaceId` null or left out means a global setting. */
export interface SettingsRepository {
  get(key: string, workspaceId?: string | null): Promise<JsonValue | null>
  set(key: string, value: JsonValue, workspaceId?: string | null): Promise<Setting>
  delete(key: string, workspaceId?: string | null): Promise<void>
  list(workspaceId?: string | null): Promise<Setting[]>
}

/** Usage events waiting to be sent (ADR 019). */
export interface OutboxRepository {
  enqueue(kind: string, payload: JsonValue): Promise<OutboxEvent>
  /** Events with `nextAttemptAt <= now`, oldest first. */
  due(input?: { now?: number; limit?: number }): Promise<OutboxEvent[]>
  /** Counts a failed send and schedules the next try. */
  retryLater(id: string, nextAttemptAt: number): Promise<void>
  /** Removes sent events. */
  remove(ids: string[]): Promise<void>
  count(): Promise<number>
  /** Drops events created before `before`, then all but the newest `keep`. Returns how many. */
  prune(input: { before: number; keep: number }): Promise<number>
}

/** This install's ID and notice state (ADR 019). Device only, never in a backup. */
export interface UsageRepository {
  /** Creates the install on first call. */
  install(): Promise<UsageInstall>
  /** Notes that the usage notice was on screen. Keeps the first time. */
  noticeShown(): Promise<UsageInstall>
  dismissNotice(): Promise<UsageInstall>
  /** True for the first call with a given UTC day (`YYYY-MM-DD`), false after. */
  claimAppOpened(day: string): Promise<boolean>
}

/**
 * The repositories of one workspace's content. Personal (SQLite) and team (Supabase) workspaces
 * both have them; the team adapter implements only this part.
 */
export interface WorkspaceContent {
  folders: FoldersRepository
  projects: ProjectsRepository
  designs: DesignsRepository
  designVersions: DesignVersionsRepository
  assets: AssetsRepository
  recipients: RecipientsRepository
  batches: BatchesRepository
  keys: KeysRepository
  settings: SettingsRepository
}

/** What the app uses: workspace content, plus the workspace list and the device's usage data. */
export interface DataSource extends WorkspaceContent {
  workspaces: WorkspacesRepository
  outbox: OutboxRepository
  usage: UsageRepository
}

type MethodNames<T> = {
  [K in keyof T]: T[K] extends (...args: never[]) => unknown ? K : never
}[keyof T]

/** Every method of every repository. The worker RPC uses it as an allowlist. */
export const DATA_SOURCE_METHODS = {
  workspaces: ['list', 'get', 'create', 'rename', 'delete'],
  folders: ['list', 'get', 'create', 'update', 'delete'],
  projects: ['list', 'get', 'create', 'update', 'delete'],
  designs: ['list', 'get', 'create', 'update', 'delete'],
  designVersions: ['list', 'get', 'save', 'restore', 'rename', 'delete'],
  assets: ['list', 'get', 'create', 'bytes', 'rename', 'delete'],
  recipients: [
    'lists',
    'getList',
    'createList',
    'updateList',
    'deleteList',
    'rows',
    'replaceRows',
    'appendRows',
    'updateRow',
    'deleteRows',
    'photos',
    'putPhotos',
    'photoBytes',
    'deletePhotos',
    'photosByKeys',
  ],
  batches: [
    'list',
    'get',
    'create',
    'addRows',
    'setStatus',
    'rows',
    'photos',
    'photoBytes',
    'delete',
  ],
  keys: ['list', 'get', 'create', 'rename', 'delete'],
  settings: ['get', 'set', 'delete', 'list'],
  outbox: ['enqueue', 'due', 'retryLater', 'remove', 'count', 'prune'],
  usage: ['install', 'noticeShown', 'dismissNotice', 'claimAppOpened'],
} as const satisfies { [K in keyof DataSource]: readonly MethodNames<DataSource[K]>[] }

export type ServiceManifest = Readonly<Record<string, readonly string[]>>
