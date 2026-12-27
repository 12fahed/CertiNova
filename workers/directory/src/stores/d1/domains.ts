import type { DomainRow, DomainStatus, DomainStore, InsertOutcome } from '../types.ts'

interface Row {
  team_id: string
  domain: string
  token: string
  status: DomainStatus
  created_at: number
  verified_at: number | null
  last_checked_at: number | null
}

const COLUMNS = 'team_id, domain, token, status, created_at, verified_at, last_checked_at'

function toDomain(row: Row): DomainRow {
  return {
    teamId: row.team_id,
    domain: row.domain,
    token: row.token,
    status: row.status,
    createdAt: row.created_at,
    verifiedAt: row.verified_at,
    lastCheckedAt: row.last_checked_at,
  }
}

export class D1DomainStore implements DomainStore {
  constructor(private readonly db: D1Database) {}

  async insert(row: DomainRow, maxPerTeam: number): Promise<InsertOutcome> {
    const result = await this.db
      .prepare(
        `INSERT INTO domains (${COLUMNS})
         SELECT ?1, ?2, ?3, 'pending', ?4, NULL, NULL
         WHERE (SELECT count(*) FROM domains WHERE team_id = ?1) < ?5
         ON CONFLICT DO NOTHING`,
      )
      .bind(row.teamId, row.domain, row.token, row.createdAt, maxPerTeam)
      .run()
    if (result.meta.changes > 0) return 'inserted'
    return (await this.get(row.teamId, row.domain)) ? 'exists' : 'limit'
  }

  async get(teamId: string, domain: string): Promise<DomainRow | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM domains WHERE team_id = ?1 AND domain = ?2`)
      .bind(teamId, domain)
      .first<Row>()
    return row && toDomain(row)
  }

  async listByTeam(teamId: string): Promise<DomainRow[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM domains WHERE team_id = ?1 ORDER BY domain`)
      .bind(teamId)
      .all<Row>()
    return results.map(toDomain)
  }

  async verifiedNames(teamId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare(
        "SELECT domain FROM domains WHERE team_id = ?1 AND status = 'verified' ORDER BY domain",
      )
      .bind(teamId)
      .all<{ domain: string }>()
    return results.map((row) => row.domain)
  }

  async verifiedHolder(domain: string): Promise<DomainRow | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM domains WHERE domain = ?1 AND status = 'verified'`)
      .bind(domain)
      .first<Row>()
    return row && toDomain(row)
  }

  async markChecked(
    teamId: string,
    domain: string,
    status: DomainStatus,
    now: number,
  ): Promise<void> {
    await this.db
      .prepare(
        `UPDATE domains SET status = ?3, last_checked_at = ?4,
           verified_at = CASE WHEN ?3 = 'verified' THEN verified_at ELSE NULL END
         WHERE team_id = ?1 AND domain = ?2`,
      )
      .bind(teamId, domain, status, now)
      .run()
  }

  async markVerified(
    teamId: string,
    domain: string,
    now: number,
    fromTeamId: string | null,
  ): Promise<void> {
    const verify = this.db
      .prepare(
        `UPDATE domains SET status = 'verified', verified_at = coalesce(verified_at, ?3),
           last_checked_at = ?3
         WHERE team_id = ?1 AND domain = ?2`,
      )
      .bind(teamId, domain, now)
    if (fromTeamId === null) {
      await verify.run()
      return
    }
    const release = this.db
      .prepare(
        `UPDATE domains SET status = 'failed', verified_at = NULL
         WHERE team_id = ?1 AND domain = ?2`,
      )
      .bind(fromTeamId, domain)
    await this.db.batch([release, verify])
  }

  async delete(teamId: string, domain: string): Promise<boolean> {
    const result = await this.db
      .prepare('DELETE FROM domains WHERE team_id = ?1 AND domain = ?2')
      .bind(teamId, domain)
      .run()
    return result.meta.changes > 0
  }
}
