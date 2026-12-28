import type { SqlExecutor } from '../sql/driver.ts'

export interface Migration {
  version: number
  name: string
  up: string | ((tx: SqlExecutor) => Promise<void>)
}

// Append only. Never edit a released migration: add a new one.
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'device schema',
    up: /* sql */ `
      CREATE TABLE workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;

      CREATE TABLE folders (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        parent_id TEXT REFERENCES folders (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX folders_workspace_parent ON folders (workspace_id, parent_id);
      CREATE INDEX folders_parent ON folders (parent_id);

      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES folders (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX projects_workspace_folder ON projects (workspace_id, folder_id);
      CREATE INDEX projects_folder ON projects (folder_id);

      CREATE TABLE designs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        document TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX designs_project ON designs (project_id);

      CREATE TABLE design_versions (
        id TEXT PRIMARY KEY,
        design_id TEXT NOT NULL REFERENCES designs (id) ON DELETE CASCADE,
        number INTEGER NOT NULL,
        reason TEXT NOT NULL CHECK (reason IN ('manual', 'issue', 'restore')),
        label TEXT,
        document TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE (design_id, number)
      ) STRICT;

      CREATE TABLE asset_blobs (
        sha256 TEXT PRIMARY KEY,
        size INTEGER NOT NULL,
        data BLOB NOT NULL
      ) STRICT;

      CREATE TABLE assets (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('template', 'image', 'font')),
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        sha256 TEXT NOT NULL REFERENCES asset_blobs (sha256),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX assets_workspace_kind ON assets (workspace_id, kind);
      CREATE INDEX assets_sha256 ON assets (sha256);

      CREATE TABLE recipient_lists (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        columns TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        purged_at INTEGER
      ) STRICT;
      CREATE INDEX recipient_lists_project ON recipient_lists (project_id);

      CREATE TABLE recipient_rows (
        id TEXT PRIMARY KEY,
        list_id TEXT NOT NULL REFERENCES recipient_lists (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        "values" TEXT NOT NULL
      ) STRICT;
      CREATE INDEX recipient_rows_list_position ON recipient_rows (list_id, position);

      CREATE TABLE keys (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        algorithm TEXT NOT NULL,
        public_key BLOB NOT NULL,
        created_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX keys_workspace ON keys (workspace_id);

      CREATE TABLE batches (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
        design_id TEXT REFERENCES designs (id) ON DELETE SET NULL,
        design_version_id TEXT REFERENCES design_versions (id) ON DELETE SET NULL,
        recipient_list_id TEXT REFERENCES recipient_lists (id) ON DELETE SET NULL,
        key_id TEXT REFERENCES keys (id) ON DELETE SET NULL,
        kind TEXT NOT NULL CHECK (kind IN ('plain', 'sample', 'verifiable')),
        status TEXT NOT NULL CHECK (status IN ('draft', 'issuing', 'issued', 'failed', 'cancelled')),
        row_count INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        purged_at INTEGER
      ) STRICT;
      CREATE INDEX batches_project_created ON batches (project_id, created_at);
      CREATE INDEX batches_design_version ON batches (design_version_id);
      CREATE INDEX batches_design ON batches (design_id);
      CREATE INDEX batches_recipient_list ON batches (recipient_list_id);
      CREATE INDEX batches_key ON batches (key_id);

      CREATE TABLE batch_rows (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES batches (id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        "values" TEXT NOT NULL,
        record BLOB,
        signature BLOB
      ) STRICT;
      CREATE INDEX batch_rows_batch_position ON batch_rows (batch_id, position);

      CREATE TABLE settings (
        workspace_id TEXT REFERENCES workspaces (id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE UNIQUE INDEX settings_scope_key ON settings (coalesce(workspace_id, ''), key);

      CREATE TABLE outbox (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_attempt_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX outbox_next_attempt ON outbox (next_attempt_at);
    `,
  },
  {
    version: 2,
    name: 'recipient field map, source and photos',
    up: /* sql */ `
      ALTER TABLE recipient_lists ADD COLUMN field_map TEXT NOT NULL DEFAULT '{}';
      ALTER TABLE recipient_lists ADD COLUMN source TEXT;

      CREATE TABLE recipient_photos (
        id TEXT PRIMARY KEY,
        list_id TEXT NOT NULL REFERENCES recipient_lists (id) ON DELETE CASCADE,
        file_key TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        sha256 TEXT NOT NULL REFERENCES asset_blobs (sha256),
        created_at INTEGER NOT NULL,
        UNIQUE (list_id, file_key)
      ) STRICT;
      CREATE INDEX recipient_photos_sha256 ON recipient_photos (sha256);
    `,
  },
  {
    version: 3,
    name: 'batch photos and options',
    up: /* sql */ `
      ALTER TABLE batches ADD COLUMN options TEXT;
      CREATE TABLE batch_photos (
        batch_id TEXT NOT NULL REFERENCES batches (id) ON DELETE CASCADE,
        file_key TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime TEXT NOT NULL,
        size INTEGER NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        sha256 TEXT NOT NULL REFERENCES asset_blobs (sha256),
        PRIMARY KEY (batch_id, file_key)
      ) STRICT;
      CREATE INDEX batch_photos_sha256 ON batch_photos (sha256);
    `,
  },
  {
    version: 4,
    name: 'usage install',
    // One row: this install's random ID and its notice state (ADR 019). Never in backups.
    up: /* sql */ `
      CREATE TABLE usage_install (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        install_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        notice_shown_at INTEGER,
        notice_dismissed_at INTEGER,
        opened_day TEXT
      ) STRICT;
      CREATE INDEX outbox_created ON outbox (created_at);
    `,
  },
]

export const SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? 0
