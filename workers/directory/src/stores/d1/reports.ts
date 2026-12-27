import type { ReportRow, ReportStore, SaltStore } from '../types.ts'

export class D1ReportStore implements ReportStore {
  constructor(private readonly db: D1Database) {}

  async insert(row: ReportRow): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO reports (id, key_id, team_id, reason, message, reporter_hash, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(row.id, row.keyId, row.teamId, row.reason, row.message, row.reporterHash, row.createdAt)
      .run()
  }

  async countSince(reporterHash: string, since: number): Promise<number> {
    const row = await this.db
      .prepare('SELECT count(*) AS n FROM reports WHERE reporter_hash = ?1 AND created_at >= ?2')
      .bind(reporterHash, since)
      .first<{ n: number }>()
    return row?.n ?? 0
  }
}

export class D1SaltStore implements SaltStore {
  constructor(private readonly db: D1Database) {}

  async forDay(day: number, fresh: string): Promise<string> {
    const [, , current] = await this.db.batch<{ salt: string }>([
      this.db
        .prepare('INSERT OR IGNORE INTO ip_salts (day, salt) VALUES (?1, ?2)')
        .bind(day, fresh),
      this.db.prepare('DELETE FROM ip_salts WHERE day < ?1').bind(day),
      this.db.prepare('SELECT salt FROM ip_salts WHERE day = ?1').bind(day),
    ])
    const salt = current?.results[0]?.salt
    if (!salt) throw new Error('missing IP salt')
    return salt
  }
}
