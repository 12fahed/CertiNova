import type { SqlExecutor } from '../sql/driver.ts'

export interface WorkspaceStats {
  workspaceId: string
  name: string
  counts: {
    folders: number
    projects: number
    designs: number
    designVersions: number
    assets: number
    recipientLists: number
    recipientRows: number
    recipientPhotos: number
    batches: number
    batchRows: number
    keys: number
  }
  /** Bytes of asset files, counted once per asset even when files are shared. */
  assetBytes: number
  /** Bytes of recipient photos, counted once per photo. */
  photoBytes: number
  /** Approximate bytes of designs, versions and rows. */
  dataBytes: number
}

type StatsRow = WorkspaceStats['counts'] & {
  id: string
  name: string
  assetBytes: number
  photoBytes: number
  dataBytes: number
}

export interface DataSummary {
  workspaces: WorkspaceStats[]
  /** Size of the whole database file. */
  databaseBytes: number
}

export interface StatsService {
  /** For the "Your data" page. */
  summary(): Promise<DataSummary>
}

export function createStatsService(db: SqlExecutor): StatsService {
  return {
    async summary() {
      const rows = await db.all<StatsRow>(
        `SELECT w.id, w.name,
          (SELECT count(*) FROM folders WHERE workspace_id = w.id) AS folders,
          (SELECT count(*) FROM projects WHERE workspace_id = w.id) AS projects,
          (SELECT count(*) FROM designs d JOIN projects p ON p.id = d.project_id
             WHERE p.workspace_id = w.id) AS designs,
          (SELECT count(*) FROM design_versions v JOIN designs d ON d.id = v.design_id
             JOIN projects p ON p.id = d.project_id WHERE p.workspace_id = w.id) AS designVersions,
          (SELECT count(*) FROM assets WHERE workspace_id = w.id) AS assets,
          (SELECT count(*) FROM recipient_lists l JOIN projects p ON p.id = l.project_id
             WHERE p.workspace_id = w.id) AS recipientLists,
          (SELECT count(*) FROM recipient_rows r JOIN recipient_lists l ON l.id = r.list_id
             JOIN projects p ON p.id = l.project_id WHERE p.workspace_id = w.id) AS recipientRows,
          (SELECT count(*) FROM recipient_photos r JOIN recipient_lists l ON l.id = r.list_id
             JOIN projects p ON p.id = l.project_id WHERE p.workspace_id = w.id) AS recipientPhotos,
          (SELECT count(*) FROM batches b JOIN projects p ON p.id = b.project_id
             WHERE p.workspace_id = w.id) AS batches,
          (SELECT count(*) FROM batch_rows r JOIN batches b ON b.id = r.batch_id
             JOIN projects p ON p.id = b.project_id WHERE p.workspace_id = w.id) AS batchRows,
          (SELECT count(*) FROM keys WHERE workspace_id = w.id) AS keys,
          (SELECT coalesce(sum(size), 0) FROM assets WHERE workspace_id = w.id) AS assetBytes,
          (SELECT coalesce(sum(r.size), 0) FROM recipient_photos r
             JOIN recipient_lists l ON l.id = r.list_id JOIN projects p ON p.id = l.project_id
             WHERE p.workspace_id = w.id) AS photoBytes,
          (SELECT coalesce(sum(length(d.document)), 0) FROM designs d
             JOIN projects p ON p.id = d.project_id WHERE p.workspace_id = w.id)
          + (SELECT coalesce(sum(length(v.document)), 0) FROM design_versions v
             JOIN designs d ON d.id = v.design_id JOIN projects p ON p.id = d.project_id
             WHERE p.workspace_id = w.id)
          + (SELECT coalesce(sum(length(r."values")), 0) FROM recipient_rows r
             JOIN recipient_lists l ON l.id = r.list_id JOIN projects p ON p.id = l.project_id
             WHERE p.workspace_id = w.id)
          + (SELECT coalesce(sum(length(r."values") + coalesce(length(r.record), 0)
               + coalesce(length(r.signature), 0)), 0) FROM batch_rows r
             JOIN batches b ON b.id = r.batch_id JOIN projects p ON p.id = b.project_id
             WHERE p.workspace_id = w.id) AS dataBytes
        FROM workspaces w ORDER BY w.created_at, w.id`,
      )
      const pages = await db.get<{ page_count: number }>('PRAGMA page_count')
      const size = await db.get<{ page_size: number }>('PRAGMA page_size')
      return {
        workspaces: rows.map(({ id, name, assetBytes, photoBytes, dataBytes, ...counts }) => ({
          workspaceId: id,
          name,
          counts,
          assetBytes,
          photoBytes,
          dataBytes,
        })),
        databaseBytes: (pages?.page_count ?? 0) * (size?.page_size ?? 0),
      }
    },
  }
}
