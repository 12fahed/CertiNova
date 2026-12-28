import type { Logger } from '../log.ts'
import {
  TEAM_STATES_PER_CALL,
  TeamStatesError,
  type TeamStateRow,
  type TeamStateSource,
} from '../reconcile/team-states.ts'
import type { IssuerStore, KeyRow, KeyStore, RetireReason } from '../stores/types.ts'
import type { Clock } from '../time.ts'

export const RECONCILE = {
  /** Teams per run. Each costs a key list and a few D1 writes; Supabase gets one call per 100. */
  maxTeams: 500,
  /** A team is reconciled at most once in this time. */
  intervalMs: 20 * 3_600_000,
} as const

export interface ReconcileRun {
  readonly teams: number
  readonly retired: number
  readonly deletedTeams: number
  /** Teams Supabase never saw. Left alone. */
  readonly unknownTeams: number
  /** Set when the run stopped early because Supabase did not answer. */
  readonly stopped: TeamStatesError['reason'] | null
}

/** Why a key must be retired now, or null. Compromised and retired keys are left as they are. */
export function retireReason(key: KeyRow, team: TeamStateRow): RetireReason | null {
  if (key.status !== 'active' || team.state === 'unknown') return null
  if (team.state === 'deleted') return 'team_deleted'
  return team.memberIds.includes(key.createdBy) ? null : 'member_left'
}

export interface ReconcileDeps {
  readonly issuers: IssuerStore
  readonly keys: KeyStore
  readonly source: TeamStateSource
  readonly clock: Clock
  readonly log: Logger
}

/**
 * The nightly reconcile with Supabase (threat model F5): retires the keys of deleted teams and
 * of members who left. Never un-retires, and never touches a compromised key.
 */
export class ReconcileService {
  constructor(private readonly deps: ReconcileDeps) {}

  async run(): Promise<ReconcileRun> {
    const now = this.deps.clock()
    const due = await this.deps.issuers.dueForReconcile(
      now - RECONCILE.intervalMs,
      RECONCILE.maxTeams,
    )
    const run = { teams: 0, retired: 0, deletedTeams: 0, unknownTeams: 0 }
    for (let start = 0; start < due.length; start += TEAM_STATES_PER_CALL) {
      const batch = due.slice(start, start + TEAM_STATES_PER_CALL)
      let states: TeamStateRow[]
      try {
        states = await this.deps.source.states(batch)
      } catch (error) {
        if (!(error instanceof TeamStatesError)) throw error
        return { ...run, stopped: error.reason }
      }
      const byTeam = new Map(states.map((row) => [row.teamId, row]))
      for (const teamId of batch) {
        const team = byTeam.get(teamId) ?? { teamId, state: 'unknown', memberIds: [] }
        if (team.state === 'deleted') run.deletedTeams++
        if (team.state === 'unknown') run.unknownTeams++
        run.retired += await this.reconcileTeam(team, now)
      }
      await this.deps.issuers.markReconciled(batch, now)
      run.teams += batch.length
    }
    return { ...run, stopped: null }
  }

  private async reconcileTeam(team: TeamStateRow, now: number): Promise<number> {
    let retired = 0
    for (const key of await this.deps.keys.listByTeam(team.teamId)) {
      const reason = retireReason(key, team)
      if (!reason) continue
      if (await this.deps.keys.retireActive(key.keyId, now, reason)) {
        retired++
        this.deps.log.info('key_retired', { keyId: key.keyId, reason })
      }
    }
    return retired
  }
}
