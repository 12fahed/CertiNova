import type { DesignRow, DesignStore, InsertOutcome } from '../types.ts'

interface Row {
  team_id: string
  hash: string
  object_key: string
  size: number
  created_at: number
  created_by: string
}

const COLUMNS = 'team_id, hash, object_key, size, created_at, created_by'

function toDesign(row: Row): DesignRow {
  return {
    teamId: row.team_id,
    hash: row.hash,
    objectKey: row.object_key,
    size: row.size,
    createdAt: row.created_at,
    createdBy: row.created_by,
  }
}

export class D1DesignStore implements DesignStore {
  constructor(private readonly db: D1Database) {}

  async insert(row: DesignRow, maxPerTeam: number): Promise<InsertOutcome> {
    const result = await this.db
      .prepare(
        `INSERT INTO published_designs (${COLUMNS})
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT count(*) FROM published_designs WHERE team_id = ?1) < ?7
         ON CONFLICT DO NOTHING`,
      )
      .bind(row.teamId, row.hash, row.objectKey, row.size, row.createdAt, row.createdBy, maxPerTeam)
      .run()
    if (result.meta.changes > 0) return 'inserted'
    return (await this.get(row.teamId, row.hash)) ? 'exists' : 'limit'
  }

  async get(teamId: string, hash: string): Promise<DesignRow | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM published_designs WHERE team_id = ?1 AND hash = ?2`)
      .bind(teamId, hash)
      .first<Row>()
    return row && toDesign(row)
  }

  async countByTeam(teamId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT count(*) AS n FROM published_designs WHERE team_id = ?1')
      .bind(teamId)
      .first<{ n: number }>()
    return row?.n ?? 0
  }

  async listByTeam(teamId: string): Promise<DesignRow[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM published_designs WHERE team_id = ?1 ORDER BY created_at`)
      .bind(teamId)
      .all<Row>()
    return results.map(toDesign)
  }

  async delete(teamId: string, hash: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM published_designs WHERE team_id = ?1 AND hash = ?2')
      .bind(teamId, hash)
      .run()
    return result.meta.changes > 0
  }

  async publishedObject(hash: string): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT object_key FROM published_designs WHERE hash = ?1 LIMIT 1')
      .bind(hash)
      .first<{ object_key: string }>()
    return row?.object_key ?? null
  }
}
