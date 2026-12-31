import type { InsertOutcome, KeyRow, KeyStatus, KeyStore, RetireReason } from '../types.ts'

interface Row {
  key_id: string
  public_key: string
  team_id: string
  label: string
  created_by: string
  created_at: number
  status: KeyStatus
  retired_at: number | null
  retired_reason: RetireReason | null
  compromised_from: number | null
}

const INSERT_COLUMNS =
  'key_id, public_key, team_id, label, created_by, created_at, status, retired_at, compromised_from'
const COLUMNS = `${INSERT_COLUMNS}, retired_reason`

function toKey(row: Row): KeyRow {
  return {
    keyId: row.key_id,
    publicKey: row.public_key,
    teamId: row.team_id,
    label: row.label,
    createdBy: row.created_by,
    createdAt: row.created_at,
    status: row.status,
    retiredAt: row.retired_at,
    retiredReason: row.retired_reason,
    compromisedFrom: row.compromised_from,
  }
}

export class D1KeyStore implements KeyStore {
  constructor(private readonly db: D1Database) {}

  async insert(row: KeyRow, maxActive: number): Promise<InsertOutcome> {
    // The count and the insert run as one statement, so two requests cannot both pass the cap.
    const result = await this.db
      .prepare(
        `INSERT INTO keys (${INSERT_COLUMNS})
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'active', NULL, NULL
         WHERE (SELECT count(*) FROM keys WHERE team_id = ?3 AND status = 'active') < ?7
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        row.keyId,
        row.publicKey,
        row.teamId,
        row.label,
        row.createdBy,
        row.createdAt,
        maxActive,
      )
      .run()
    if (result.meta.changes > 0) return 'inserted'
    const existing = await this.db
      .prepare('SELECT 1 FROM keys WHERE key_id = ?1 OR public_key = ?2')
      .bind(row.keyId, row.publicKey)
      .first()
    return existing ? 'exists' : 'limit'
  }

  async get(keyId: string): Promise<KeyRow | null> {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS} FROM keys WHERE key_id = ?1`)
      .bind(keyId)
      .first<Row>()
    return row && toKey(row)
  }

  async listByTeam(teamId: string): Promise<KeyRow[]> {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM keys WHERE team_id = ?1 ORDER BY created_at, key_id`)
      .bind(teamId)
      .all<Row>()
    return results.map(toKey)
  }

  async setStatus(
    keyId: string,
    status: KeyStatus,
    retiredAt: number | null,
    compromisedFrom: number | null,
  ): Promise<void> {
    await this.db
      .prepare(
        'UPDATE keys SET status = ?2, retired_at = ?3, compromised_from = ?4 WHERE key_id = ?1',
      )
      .bind(keyId, status, retiredAt, compromisedFrom)
      .run()
  }

  async retireActive(keyId: string, retiredAt: number, reason: RetireReason): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE keys SET status = 'retired', retired_at = ?2, retired_reason = ?3
         WHERE key_id = ?1 AND status = 'active'`,
      )
      .bind(keyId, retiredAt, reason)
      .run()
    return result.meta.changes > 0
  }
}
