import type { RevocationListState, RevocationReason, RevocationStore } from '../types.ts'

interface StateRow {
  sequence: number
  updated_at: number
}

// Bumps the list version only when the statement before it changed rows. D1 runs a batch as
// one transaction, so the list and its sequence number never disagree.
const BUMP = `INSERT INTO revocation_lists (key_id, sequence, updated_at)
  SELECT ?1, 1, ?2 WHERE changes() > 0
  ON CONFLICT (key_id) DO UPDATE SET sequence = sequence + 1, updated_at = excluded.updated_at`

const STATE = 'SELECT sequence, updated_at FROM revocation_lists WHERE key_id = ?1'

const toState = (row: StateRow | undefined | null): RevocationListState | null =>
  row ? { sequence: row.sequence, updatedAt: row.updated_at } : null

export class D1RevocationStore implements RevocationStore {
  constructor(private readonly db: D1Database) {}

  async add(
    keyId: string,
    teamId: string,
    ids: readonly string[],
    reason: RevocationReason | null,
    now: number,
  ): Promise<{ changed: number; state: RevocationListState | null }> {
    // json_each takes the whole ID list as one bound value, well under D1's parameter limit.
    const [insert, , state] = await this.db.batch<StateRow>([
      this.db
        .prepare(
          `INSERT INTO revocations (key_id, certificate_id, team_id, revoked_at, reason)
           SELECT ?1, value, ?2, ?3, ?4 FROM json_each(?5) WHERE true
           ON CONFLICT DO NOTHING`,
        )
        .bind(keyId, teamId, now, reason, JSON.stringify(ids)),
      this.db.prepare(BUMP).bind(keyId, now),
      this.db.prepare(STATE).bind(keyId),
    ])
    return { changed: insert!.meta.changes, state: toState(state!.results[0]) }
  }

  async remove(
    keyId: string,
    ids: readonly string[],
    now: number,
  ): Promise<{ changed: number; state: RevocationListState | null }> {
    const [removed, , state] = await this.db.batch<StateRow>([
      this.db
        .prepare(
          `DELETE FROM revocations
           WHERE key_id = ?1 AND certificate_id IN (SELECT value FROM json_each(?2))`,
        )
        .bind(keyId, JSON.stringify(ids)),
      this.db.prepare(BUMP).bind(keyId, now),
      this.db.prepare(STATE).bind(keyId),
    ])
    return { changed: removed!.meta.changes, state: toState(state!.results[0]) }
  }

  async count(keyId: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT count(*) AS n FROM revocations WHERE key_id = ?1')
      .bind(keyId)
      .first<{ n: number }>()
    return row?.n ?? 0
  }

  async state(keyId: string): Promise<RevocationListState | null> {
    return toState(await this.db.prepare(STATE).bind(keyId).first<StateRow>())
  }

  async ids(keyId: string): Promise<string[]> {
    const { results } = await this.db
      .prepare('SELECT certificate_id FROM revocations WHERE key_id = ?1 ORDER BY certificate_id')
      .bind(keyId)
      .all<{ certificate_id: string }>()
    return results.map((row) => row.certificate_id)
  }
}
