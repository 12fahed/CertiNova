import { StorageError, notFound } from '../errors.ts'
import type { TeamClient } from './client.ts'
import { unwrap, unwrapNullable } from './errors.ts'

export interface TeamLimits {
  /** Members plus pending invites. */
  members: number
  storageBytes: number
  recipientRows: number
  /** Teams one account may own, its team of one included. */
  ownedTeams: number
}

export interface TeamUsage {
  teamId: string
  members: number
  pendingInvites: number
  storageBytes: number
  recipientRows: number
}

export interface LimitsService {
  limits(): Promise<TeamLimits>
  usage(teamId: string): Promise<TeamUsage>
}

export class SupabaseLimits implements LimitsService {
  readonly #client: TeamClient
  #limits: TeamLimits | null = null

  constructor(client: TeamClient) {
    this.#client = client
  }

  async limits(): Promise<TeamLimits> {
    if (this.#limits) return this.#limits
    const [row] = unwrap(await this.#client.rpc('team_limits'))
    if (!row) throw new StorageError('internal', 'No team limits')
    this.#limits = {
      members: row.members,
      storageBytes: row.storage_bytes,
      recipientRows: row.recipient_rows,
      ownedTeams: row.owned_teams,
    }
    return this.#limits
  }

  async usage(teamId: string): Promise<TeamUsage> {
    const usage = unwrapNullable(
      await this.#client.from('team_usage').select().eq('team_id', teamId).maybeSingle(),
    )
    if (!usage) throw notFound('Team', teamId)
    const members = await this.#client
      .from('team_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('team_id', teamId)
    unwrapNullable(members)
    const invites = await this.#client
      .from('team_invites')
      .select('id', { count: 'exact', head: true })
      .eq('team_id', teamId)
      .is('revoked_at', null)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
    unwrapNullable(invites)
    return {
      teamId,
      members: members.count ?? 0,
      pendingInvites: invites.count ?? 0,
      storageBytes: usage.storage_bytes,
      recipientRows: usage.recipient_rows,
    }
  }
}
