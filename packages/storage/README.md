# @certinova/storage

Data for both kinds of workspace (ADR [001](../../docs/adr/001-build-local-first.md), [016](../../docs/adr/016-online-team-workspaces.md)): personal workspaces in SQLite on the device (schema, migrations, repositories, backup and the retention rule), and team workspaces in Supabase (see [Team workspaces](#team-workspaces)).

| Entry                         | Runs in             | Use                                                                          |
| ----------------------------- | ------------------- | ---------------------------------------------------------------------------- |
| `@certinova/storage/web`      | Browser main thread | `openLocalDatabase()`: SQLite WASM on OPFS in a worker                       |
| `@certinova/storage`          | Anywhere            | Types, `DataSource` interfaces, SQLite repositories, migrations, backup code |
| `@certinova/storage/node`     | Node                | `openNodeDriver()` on `node:sqlite`, for tests and scripts                   |
| `@certinova/storage/tauri`    | Desktop webview     | `openTauriDriver(invoke)`: native SQLite through the desktop app's commands  |
| `@certinova/storage/supabase` | Browser main thread | Team adapter, teams, members, invites, locks, change feed, auth              |

## Open the database in the web app

```ts
import { openLocalDatabase } from '@certinova/storage/web'

const result = await openLocalDatabase({ appVersion: '2.0.0' })

switch (result.kind) {
  case 'ready':
    // result.data: DataSource, result.local: LocalServices
    result.onLockLost(({ takeOver }) => {
      // Another tab pressed "Use here". Every call now rejects with code 'lock-lost'.
      // Show "CertiNova is open in another tab" with a "Use here" button that calls takeOver().
    })
    break
  case 'busy':
    // Another tab holds the database. "Use here" button: await result.takeOver()
    break
  case 'unsupported':
    // Show a message for result.reason (see below). result.message has details.
    break
}
```

`openLocalDatabase()` never throws. `takeOver()` returns a new `OpenResult` (normally `ready`).

```ts
type OpenResult =
  | {
      kind: 'ready'
      data: DataSource
      local: LocalServices
      persisted: boolean // browser promised not to evict the data
      schemaVersion: number
      onLockLost(listener: (event: { takeOver(): Promise<OpenResult> }) => void): () => void
      requestPersistence(): Promise<boolean> // ask again, e.g. from a click
      storageEstimate(): Promise<{ usage: number; quota: number } | null>
      close(): Promise<void>
    }
  | { kind: 'busy'; takeOver(): Promise<OpenResult> }
  | { kind: 'unsupported'; reason: UnsupportedReason; message: string }
```

| `reason`                | Meaning                                                             |
| ----------------------- | ------------------------------------------------------------------- |
| `no-worker`             | No Web Workers                                                      |
| `no-web-locks`          | No Web Locks API                                                    |
| `no-opfs`               | No Origin Private File System                                       |
| `no-sync-access-handle` | OPFS without sync access handles (older Safari, some web views)     |
| `storage-blocked`       | The browser refused storage, usually private browsing               |
| `storage-full`          | Quota or disk is full                                               |
| `schema-too-new`        | The database comes from a newer app version: ask the user to reload |
| `init-failed`           | Anything else (WASM did not load, damaged file, timeout)            |

Options: `filename`, `requestPersistence` (default `true`: calls `navigator.storage.persist()` at open; Firefox may show a prompt, so pass `false` and call `requestPersistence()` from a click if you prefer), `appVersion` (written into backups), `createWorker`, `timeoutMs`.

### Rules for the UI

- Keep the result in a `shallowRef` (or `markRaw` it). `data` and `local` are frozen plain objects of async functions.
- Pass plain data. Arguments are copied with structured clone, and a Vue reactive proxy cannot be cloned: use `toRaw()` or a plain copy. A failed clone rejects with code `invalid`.
- Errors are `StorageError` with a `code`: `not-found`, `invalid`, `conflict`, `closed`, `lock-lost`, `backup-invalid`, `backup-too-large`, `backup-unsupported`, `internal`. Team workspaces add `unauthenticated`, `forbidden`, `limit`, `locked`, `design-lock-lost`, `offline` and `unsupported`.
- One call is one message to the worker. Use the bulk methods (`createList` with `rows`, `replaceRows`, `appendRows`, `batches.create` with `rows`, `addRows`) instead of loops.

## Data API

`DataSource` (`src/data-source.ts`) is the same for both kinds of workspace. The Supabase adapter for team workspaces (P7) implements the same interfaces.

| Repository       | Methods                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspaces`     | `list()`, `get(id)`, `create({ name })`, `rename(id, name)`, `delete(id)`                                                                                                                                                                                                                                                                                                                                        |
| `folders`        | `list(workspaceId)`, `get`, `create({ workspaceId, name, parentId? })`, `update(id, { name?, parentId? })`, `delete`                                                                                                                                                                                                                                                                                             |
| `projects`       | `list(workspaceId, { folderId? })` (`null` = top level), `get`, `create({ workspaceId, name, folderId? })`, `update(id, { name?, folderId? })`, `delete`                                                                                                                                                                                                                                                         |
| `designs`        | `list(projectId)`, `get`, `create({ projectId, name, document })`, `update(id, { name?, document? })`, `delete`                                                                                                                                                                                                                                                                                                  |
| `designVersions` | `list(designId)` (newest first, no documents), `get(id)`, `save(designId, { label? })`, `restore(versionId)`, `rename(versionId, label)`, `delete`                                                                                                                                                                                                                                                               |
| `assets`         | `list(workspaceId, { kind? })`, `get`, `create({ workspaceId, kind, name, mime, bytes })`, `bytes(id)`, `rename`, `delete`                                                                                                                                                                                                                                                                                       |
| `recipients`     | `lists(projectId)`, `getList`, `createList({ projectId, name, columns, rows?, fieldMap?, source? })`, `updateList(id, { name?, columns?, fieldMap?, source? })`, `deleteList`, `rows(listId, { offset?, limit? })`, `replaceRows`, `appendRows`, `updateRow`, `deleteRows(rowIds)`, `photos(listId)`, `putPhotos(listId, photos)`, `photoBytes(photoId)`, `deletePhotos(photoIds)`, `photosByKeys(listId, keys)` |
| `batches`        | `list(projectId)`, `get`, `create({ projectId, kind, status?, designId?, recipientListId?, keyId?, rows?, photoIds?, options? })`, `addRows(batchId, rows, photoIds?)`, `setStatus`, `rows(batchId, page?)`, `photos(batchId)`, `photoBytes(batchId, fileKey)`, `delete`                                                                                                                                         |
| `keys`           | `list(workspaceId)`, `get`, `create({ workspaceId, label, publicKey, algorithm? })`, `rename`, `delete`. Public keys only.                                                                                                                                                                                                                                                                                       |
| `settings`       | `get(key, workspaceId?)`, `set(key, value, workspaceId?)`, `delete`, `list(workspaceId?)`. No `workspaceId` = global.                                                                                                                                                                                                                                                                                            |
| `outbox`         | `enqueue(kind, payload)`, `due({ now?, limit? })`, `retryLater(id, nextAttemptAt)`, `remove(ids)`, `count()`, `prune({ before, keep })`                                                                                                                                                                                                                                                                          |
| `usage`          | `install()` (creates the random install ID on first call), `noticeShown()`, `dismissNotice()`, `claimAppOpened(utcDay)` (true once per day)                                                                                                                                                                                                                                                                      |

`LocalServices` exist only for data on the device:

| Service     | Methods                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| `backup`    | `exportWorkspace(workspaceId)` → `Uint8Array`, `importWorkspace(Uint8Array \| Blob)` → `ImportResult` |
| `retention` | `getDays(workspaceId)`, `setDays(workspaceId, days \| null)`, `purge(now?)`                           |
| `stats`     | `summary()` → counts and bytes per workspace, plus the database size ("Your data")                    |

IDs are UUIDv7 strings. Times are epoch milliseconds. Names are trimmed and must be 1 to 200 characters.

## Recipient lists

- `fieldMap`: column name → design field key, or `null` for "not on the design". Keys and values are trimmed names. `updateList` replaces the whole map. It is not checked against `columns`.
- `source`: `{ kind: 'csv' | 'xlsx' | 'paste' | 'sheet' | 'manual', name?, sheet?, url? }` or `null`, for "312 rows from participants.xlsx". `url` must be http or https. `updateList({ source: null })` clears it.
- `rowCount` and `photoCount` come with every list.

### Photos

Photos belong to a list and are matched to rows by file name. `photoFileKey(name)` makes the key: the part after the last `/` or `\`, trimmed, NFC, lower case. Use it for the values of a photo column too. A key is unique per list.

- `putPhotos(listId, [{ fileName, mime, bytes, width, height }])` adds or replaces by key in one transaction, and returns one `RecipientPhoto` per input (no bytes). A replaced photo keeps its ID. When two inputs share a key, the last one wins. `mime` must be `image/*`, at most 20 MiB a photo (`MAX_PHOTO_BYTES`), width and height whole numbers from 1.
- `photosByKeys(listId, keys)` normalises the keys and returns `RecipientPhoto | null` for each, in order. Fetch bytes with `photoBytes(photoId)`.
- Adding or deleting photos counts as a change to the list (`updatedAt`, clears `purgedAt`).

Photo bytes live in `asset_blobs` next to asset files, stored once per SHA-256. A file is deleted when no asset, no list photo and no batch photo uses it any more: after deleting an asset, photos, a list, a batch, a project, a folder or a workspace, after replacing a photo and after a purge.

A batch keeps the photos its rows were drawn with (`batch_photos`: batch, file key, name, type, size and the SHA-256 of the bytes). `create` and `addRows` take the IDs of the list photos the rows use and copy their references, not their bytes, so the batch can be drawn again after the list's photos are replaced or deleted. A file key the batch already holds keeps its first photo.

## Versions

- "Save version" is `designVersions.save(designId, { label })` (reason `manual`).
- `batches.create({ designId, ... })` stores a version ID on the batch, in the same transaction. When the design's newest version holds its current document, whatever its reason, the batch uses that version; otherwise it snapshots the design first (reason `issue`). Issuing twice from an unchanged design gives one version.
- `restore(versionId)` snapshots the current document (reason `restore`), then replaces it.
- Each design keeps its last 20 versions. Older versions are deleted when a new one is saved, except versions that a batch uses (`pinned: true`): those stay so the batch can be drawn again. A pinned version cannot be deleted by hand.

## Backup file (`.certinova`)

A ZIP (fflate) with one workspace. Not encrypted.

```
manifest.json            format "certinova-backup", formatVersion 1, schemaVersion, app { name, version },
                         createdAt, workspace { id, name }, counts (rows per table, plus blobs)
data/<table>.json        rows of workspaces, folders, projects, designs, design_versions, assets, keys,
                         recipient_lists, recipient_rows, recipient_photos, batches, batch_rows,
                         batch_photos, settings
blobs/<sha256>           asset, list photo and batch photo files, stored without compression
```

Rows use the table's column names. JSON columns stay JSON, BLOB columns (public keys, records, signatures) are base64. Not included: global settings, the outbox, the usage install ID and notice state, and private keys (they never enter this database). An import never writes them either, so a restored backup does not clone an install.

Import checks everything before it writes: entry names, sizes declared in the ZIP (before inflating), manifest format, format version and schema version, the row counts, every column's type, that each reference points to a row in the same backup, the size and SHA-256 of each asset and photo file. Then it inserts all rows in one transaction. If any ID in the backup already exists on this device, every row gets a new ID, all references are remapped and the workspace name gets " (imported)" added. Asset files that already exist (same SHA-256) are shared. Defaults for the limits are in `DEFAULT_BACKUP_LIMITS` (1 GiB file, 2 GiB unpacked, 100,000 entries, 50 MiB per file).

Backups from an older schema import too: the manifest's `schemaVersion` says which tables and columns the file has (`since` in `src/local/backup/tables.ts`), and newer ones get defaults. A schema 1 backup has no `recipient_photos.json`, and its lists get `field_map` `{}` and `source` `null`. A schema 2 backup has no `batch_photos.json`, and its batches get `options` `null`. A table or column the backup's schema does not have is rejected. Backups from a newer schema are refused (`backup-unsupported`).

## Remove recipients after N days

A per-workspace setting, `recipients.retentionDays`, off by default. Set it with `retention.setDays(workspaceId, days)` (whole days, 1 to 3650; `null` turns it off).

`purge()` runs each time the database opens and can be called at any time. For each workspace with the setting on, with `cutoff = now - days × 24 h`:

- Each batch created before `cutoff` that is not purged yet: delete all its `batch_rows` (names, values, records, signatures). Its `batch_photos` go too, and files nothing else uses are deleted. The batch row stays with its kind, status, row count, design version, options and dates, and gets `purgedAt = now`.
- Each recipient list whose `updatedAt` is before `cutoff` and is not purged yet: delete all its rows and photos (and photo files nothing else uses). The list stays with its name, columns, field map and source, and gets `purgedAt = now`. Any change to a list's rows or photos updates `updatedAt` and clears `purgedAt`.

Designs, versions, assets and settings are never purged.

## Design

- **Where repositories run.** In the worker, next to SQLite. The main thread calls them through a typed RPC: one message per method call, so a bulk insert of 20,000 rows is one message and one transaction. A transaction never spans messages, so calls from the UI cannot interleave inside it.
- **Driver.** Repositories use the small `SqlDriver` interface (`all`, `get`, `run`, `runMany`, `exec`, `transaction`). `createSerializedDriver()` turns any synchronous SQLite (WASM oo1, `node:sqlite`) into it and runs one operation at a time. A native Tauri driver can implement `SqlDriver` directly.
- **One tab.** The worker takes a Web Lock per database file. A second tab gets `busy`. `takeOver()` requests the lock with `steal: true`; the old worker closes the database, pauses the `opfs-sahpool` VFS (which releases the file handles) and tells its tab, which ends the worker. The new worker retries opening until the handles are free.
- **OPFS VFS.** `opfs-sahpool`, so no COOP/COEP headers are needed. The app's Vite config sets `worker.format: 'es'` and excludes `@sqlite.org/sqlite-wasm` from dependency optimisation.

## Schema

Migrations live in `src/schema/migrations.ts`, append only. `migrate()` turns on foreign keys and runs each pending migration in its own transaction, tracked with `PRAGMA user_version`. A database from a newer app is refused (`schema-too-new`).

## Team workspaces

`@certinova/storage/supabase` implements the content repositories (`WorkspaceContent`: everything in `DataSource` except `workspaces`, `outbox` and `usage`) on Supabase, scoped to one team. The schema, roles, limits and RPCs are in [`supabase/README.md`](../../supabase/README.md). The client stays on the main thread.

```ts
import { createWorkspaceRouter } from '@certinova/storage'
import { createTeamAuth, createTeamClient, createTeamServices } from '@certinova/storage/supabase'

const client = createTeamClient({ url, anonKey })
const auth = createTeamAuth(client) // auth.user: Signal<AuthUser | null>
const services = createTeamServices(client) // teams, members, invites, limits, locks, changes

const data = createWorkspaceRouter({
  local: result.data, // from openLocalDatabase()
  teams: () => (auth.user.value ? services.directory : null),
  current: () => currentWorkspaceId,
})
```

`createWorkspaceRouter` returns one `DataSource`:

- `workspaces.list()` merges personal workspaces (`kind: 'personal'`) with the user's teams (`kind: 'team'`, with `role`). When the server cannot be reached, it keeps the teams it last saw. Call it before using a team's ID: that is how the router learns which IDs are teams.
- Calls that name a workspace (`folders.list`, `projects.create`, `assets.list`, `settings.get(key, workspaceId)` and so on) go to that workspace. Calls by entity ID go to the current workspace. Settings without a workspace are global and stay on the device. `outbox`, `usage` and `workspaces.create` are always local; teams are created with `services.teams.create`.
- `content(workspaceId)` returns the repositories for one workspace, and `kindOf(workspaceId)` says which kind it is.
- A team call while signed out fails with `unauthenticated`.

Services around the content:

| Service   | Methods                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------- |
| `teams`   | `list()`, `create(name)`, `rename(id, name)`, `delete(id)` (removes the files first)                             |
| `members` | `list(teamId)` (with name and email), `setRole`, `remove`, `leave`, `transferOwnership`                          |
| `invites` | `create(teamId, role)` (the token is returned once), `listPending(teamId)`, `revoke`, `preview(token)`, `accept` |
| `limits`  | `limits()`, `usage(teamId)`                                                                                      |
| `locks`   | `get`, `acquire`, `renew`, `release`, `break`. `LockKeeper` renews every 30 seconds and reports a lost lock      |
| `changes` | `subscribe(teamId, listener)` for row changes over Realtime, and `status`: `online`, `connecting`, `offline`     |

`copyProjectToTeam(source, projectId, target, teamId, options)` copies a project with its designs and versions, lists with rows, field maps and photos, and the assets its designs use. Batches stay behind. Every ID is new. It checks the team's limits first, reports progress and deletes what it made if it fails.

Errors are `StorageError`s. `reason` holds the database key (for example `member_limit`, `team_limit`, `design_locked`) or `auth:<code>` for auth errors, and `detail` holds the database detail.

Differences from personal workspaces:

- A project or folder with batches cannot be deleted (`conflict`, reason `project_has_batches`).
- `keys` is empty until P8: `create`, `rename` and `delete` fail with `unsupported`.
- Global settings (no `workspaceId`) fail with `unsupported`.
- Creating a batch larger than 1,000 rows or 4 MB takes several requests. If one fails, the batch is deleted.
- Rows are read in pages of 1,000 (the API's limit).

## Tests

```sh
pnpm --filter @certinova/storage test           # node:sqlite, in-memory
pnpm --filter @certinova/storage test:browser   # real WASM + OPFS in headless Chromium
pnpm --filter @certinova/storage test:supabase  # the team adapter against the local Supabase stack
```

The browser tests need `pnpm exec playwright install chromium` once. The Supabase tests need the local stack running with the API, Auth, Storage and Realtime (`pnpm db:start`, then `pnpm db:reset`). They create their own users with the local service key.
