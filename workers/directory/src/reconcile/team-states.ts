/**
 * - `active`: the team exists; `memberIds` are its members' user IDs.
 * - `deleted`: Supabase remembers deleting it.
 * - `unknown`: Supabase never saw it. The reconcile must not act on it: a wrong project URL
 *   would otherwise retire every key.
 */
export type TeamState = 'active' | 'deleted' | 'unknown'

export interface TeamStateRow {
  readonly teamId: string
  readonly state: TeamState
  readonly memberIds: readonly string[]
}

/** Answers "does this team still exist, and who is in it?" for the nightly reconcile. */
export interface TeamStateSource {
  /** At most `TEAM_STATES_PER_CALL` teams. Throws when the answer cannot be trusted. */
  states(teamIds: readonly string[]): Promise<TeamStateRow[]>
}

export const TEAM_STATES_PER_CALL = 100

export class TeamStatesError extends Error {
  override name = 'TeamStatesError'
  constructor(readonly reason: 'unreachable' | 'refused' | 'malformed') {
    super(`team states ${reason}`)
  }
}

export interface SupabaseTeamStatesOptions {
  readonly supabaseUrl: string
  /** The anon (publishable) key: the call runs as anon. */
  readonly anonKey: string
  /** The reconcile token. Its SHA-256 is in `private.directory_reconcile_tokens`. */
  readonly token: string
  readonly fetch?: typeof fetch
}

const STATES: ReadonlySet<string> = new Set(['active', 'deleted', 'unknown'])

/**
 * Calls `public.directory_reconcile` through PostgREST as anon with the reconcile token. That
 * one function is all the token opens; the Worker holds no service-role key.
 */
export class SupabaseTeamStates implements TeamStateSource {
  readonly #options: SupabaseTeamStatesOptions

  constructor(options: SupabaseTeamStatesOptions) {
    this.#options = options
  }

  async states(teamIds: readonly string[]): Promise<TeamStateRow[]> {
    if (teamIds.length > TEAM_STATES_PER_CALL) throw new RangeError('too many teams')
    if (!teamIds.length) return []
    const fetchImpl = this.#options.fetch ?? fetch
    let response: Response
    try {
      response = await fetchImpl(`${this.#options.supabaseUrl}/rest/v1/rpc/directory_reconcile`, {
        method: 'POST',
        headers: {
          apikey: this.#options.anonKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ token: this.#options.token, team_ids: teamIds }),
      })
    } catch {
      throw new TeamStatesError('unreachable')
    }
    if (response.status === 401 || response.status === 403) throw new TeamStatesError('refused')
    if (!response.ok) throw new TeamStatesError('unreachable')
    const rows: unknown = await response.json().catch(() => null)
    if (!Array.isArray(rows)) throw new TeamStatesError('malformed')
    const asked = new Set(teamIds)
    return rows.map((row) => parseRow(row, asked))
  }
}

function parseRow(value: unknown, asked: ReadonlySet<string>): TeamStateRow {
  const row = (value ?? {}) as { team_id?: unknown; state?: unknown; member_ids?: unknown }
  if (
    typeof row.team_id !== 'string' ||
    !asked.has(row.team_id) ||
    typeof row.state !== 'string' ||
    !STATES.has(row.state) ||
    !Array.isArray(row.member_ids) ||
    !row.member_ids.every((id) => typeof id === 'string')
  ) {
    throw new TeamStatesError('malformed')
  }
  return {
    teamId: row.team_id,
    state: row.state as TeamState,
    memberIds: row.member_ids as string[],
  }
}
