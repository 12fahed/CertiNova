import type { DataSource } from '../data-source.ts'
import type { SqlExecutor } from '../sql/driver.ts'
import { SqliteAssets } from './assets.ts'
import { SqliteBatches } from './batches.ts'
import { createContext, type ContextOptions } from './context.ts'
import { SqliteDesignVersions } from './design-versions.ts'
import { SqliteDesigns } from './designs.ts'
import { SqliteFolders } from './folders.ts'
import { SqliteKeys } from './keys.ts'
import { SqliteOutbox } from './outbox.ts'
import { SqliteProjects } from './projects.ts'
import { SqliteRecipients } from './recipients.ts'
import { SqliteSettings } from './settings.ts'
import { SqliteUsage } from './usage.ts'
import { SqliteWorkspaces } from './workspaces.ts'

/** The device adapter: every repository on one SQLite driver. Run `migrate()` first. */
export function createSqliteDataSource(db: SqlExecutor, options: ContextOptions = {}): DataSource {
  const ctx = createContext(options)
  return {
    workspaces: new SqliteWorkspaces(db, ctx),
    folders: new SqliteFolders(db, ctx),
    projects: new SqliteProjects(db, ctx),
    designs: new SqliteDesigns(db, ctx),
    designVersions: new SqliteDesignVersions(db, ctx),
    assets: new SqliteAssets(db, ctx),
    recipients: new SqliteRecipients(db, ctx),
    batches: new SqliteBatches(db, ctx),
    keys: new SqliteKeys(db, ctx),
    settings: new SqliteSettings(db, ctx),
    outbox: new SqliteOutbox(db, ctx),
    usage: new SqliteUsage(db, ctx),
  }
}
