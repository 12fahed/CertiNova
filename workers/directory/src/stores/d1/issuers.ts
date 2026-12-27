import type { IssuerRow, IssuerStore } from '../types.ts'

interface Row {
  team_id: string
  name: string
  created_at: number
}

export class D1IssuerStore implements IssuerStore {
  constructor(private readonly db: D1Database) {}

  async upsert(teamId: string, name: string, now: number): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO issuers (team_id, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)
         ON CONFLICT (team_id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at
         WHERE issuers.name <> excluded.name`,
      )
      .bind(teamId, name, now)
      .run()
  }

  async get(teamId: string): Promise<IssuerRow | null> {
    const row = await this.db
      .prepare('SELECT team_id, name, created_at FROM issuers WHERE team_id = ?1')
      .bind(teamId)
      .first<Row>()
    return row && { teamId: row.team_id, name: row.name, createdAt: row.created_at }
  }
}
