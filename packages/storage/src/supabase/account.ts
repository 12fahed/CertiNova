import { StorageError } from '../errors.ts'
import type { TeamClient } from './client.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { removeTeamObjects } from './teams.ts'

/**
 * What deleting the account does to one of its teams:
 * - `delete`: nobody else is in it, so it is deleted with the account.
 * - `blocks`: the account is its only owner and others are in it. Hand it over or delete it first.
 * - `leave`: the account leaves it; the team stays.
 */
export type AccountTeamOutcome = 'delete' | 'blocks' | 'leave'

export interface AccountTeam {
  id: string
  name: string
  outcome: AccountTeamOutcome
}

/** A team the account must hand over first, from the `owns_shared_teams` error. */
export interface BlockingTeam {
  id: string
  name: string
}

export interface AccountService {
  /** The signed-in account's teams and what deleting the account does to each. */
  deletionCheck(): Promise<AccountTeam[]>
  /**
   * Deletes the signed-in account: the files of its teams of one, then (in one transaction) those
   * teams, its memberships and the account. Fails with `conflict` (`owns_shared_teams`) while it is
   * the only owner of a team with other members; `blockingTeams(error)` lists them.
   */
  deleteAccount(): Promise<void>
}

const OUTCOMES: ReadonlySet<string> = new Set(['delete', 'blocks', 'leave'])

/** The teams an `owns_shared_teams` error names, or null for any other error. */
export function blockingTeams(error: unknown): BlockingTeam[] | null {
  if (!(error instanceof StorageError) || error.reason !== 'owns_shared_teams') return null
  try {
    const parsed: unknown = JSON.parse(error.detail ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item: unknown) => {
      const { id, name } = (item ?? {}) as { id?: unknown; name?: unknown }
      return typeof id === 'string' && typeof name === 'string' ? [{ id, name }] : []
    })
  } catch {
    return []
  }
}

export class SupabaseAccount implements AccountService {
  readonly #client: TeamClient

  constructor(client: TeamClient) {
    this.#client = client
  }

  async deletionCheck(): Promise<AccountTeam[]> {
    const rows = unwrap(await this.#client.rpc('account_deletion_check'))
    return rows.map((row) => {
      if (!OUTCOMES.has(row.outcome)) {
        throw new StorageError('internal', `Unknown outcome ${row.outcome}`)
      }
      return { id: row.team_id, name: row.team_name, outcome: row.outcome as AccountTeamOutcome }
    })
  }

  async deleteAccount(): Promise<void> {
    const teams = await this.deletionCheck()
    const blocking = teams.filter((team) => team.outcome === 'blocks')
    if (blocking.length > 0) {
      throw new StorageError('conflict', 'Hand over your shared teams first', {
        reason: 'owns_shared_teams',
        detail: JSON.stringify(blocking.map(({ id, name }) => ({ id, name }))),
      })
    }
    // The database cannot remove Storage objects: delete them while the account still owns them.
    for (const team of teams) {
      if (team.outcome === 'delete') await removeTeamObjects(this.#client, team.id)
    }
    unwrapNullable(await this.#client.rpc('delete_my_account'))
  }
}
