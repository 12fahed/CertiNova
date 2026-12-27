import { StorageError, invalid, notFound } from '../errors.ts'
import type { TeamRole, Timestamp } from '../types.ts'
import type { TeamClient } from './client.ts'
import { unwrap, unwrapNullable } from './errors.ts'
import { TEAM_ROLES, time, toRole } from './mappers.ts'
import { chunk } from './paging.ts'
import { currentUserId } from './teams.ts'

export interface TeamMember {
  teamId: string
  userId: string
  role: TeamRole
  /** From the member's profile. */
  name: string | null
  email: string | null
  avatarUrl: string | null
  joinedAt: Timestamp
}

export interface MembersService {
  /** Owners first, then by role and join date. */
  list(teamId: string): Promise<TeamMember[]>
  /**
   * Owners change anyone; admins change and remove editors and viewers. Fails with `conflict`
   * (`last_owner`) for the last owner, and with `limit` (`team_limit`) when making an owner of
   * someone who owns 3 teams.
   */
  setRole(teamId: string, userId: string, role: TeamRole): Promise<TeamMember>
  remove(teamId: string, userId: string): Promise<void>
  /** Any member leaves, except the last owner. */
  leave(teamId: string): Promise<void>
  /** Owners only: the member becomes an owner and the caller an admin. */
  transferOwnership(teamId: string, userId: string): Promise<void>
}

function requireRole(role: unknown): TeamRole {
  if (!TEAM_ROLES.includes(role as TeamRole)) throw invalid('Unknown role')
  return role as TeamRole
}

export class SupabaseMembers implements MembersService {
  readonly #client: TeamClient

  constructor(client: TeamClient) {
    this.#client = client
  }

  async list(teamId: string): Promise<TeamMember[]> {
    const rows = unwrap(
      await this.#client.from('team_members').select().eq('team_id', teamId).order('created_at'),
    )
    const profiles = new Map<
      string,
      { email: string | null; display_name: string | null; avatar_url: string | null }
    >()
    for (const part of chunk(rows.map((row) => row.user_id))) {
      const found = unwrap(
        await this.#client
          .from('profiles')
          .select('id, email, display_name, avatar_url')
          .in('id', part),
      )
      for (const profile of found) profiles.set(profile.id, profile)
    }
    const rank = (role: TeamRole) => TEAM_ROLES.indexOf(role)
    return rows
      .map((row) => {
        const profile = profiles.get(row.user_id)
        return {
          teamId: row.team_id,
          userId: row.user_id,
          role: toRole(row.role),
          name: profile?.display_name ?? null,
          email: profile?.email ?? null,
          avatarUrl: profile?.avatar_url ?? null,
          joinedAt: time(row.created_at),
        }
      })
      .sort((a, b) => rank(a.role) - rank(b.role) || a.joinedAt - b.joinedAt)
  }

  async setRole(teamId: string, userId: string, role: TeamRole): Promise<TeamMember> {
    const rows = unwrap(
      await this.#client
        .from('team_members')
        .update({ role: requireRole(role) })
        .eq('team_id', teamId)
        .eq('user_id', userId)
        .select('user_id'),
    )
    const member = (await this.list(teamId)).find((item) => item.userId === userId)
    if (!member) throw notFound('Member', userId)
    if (!rows.length) throw new StorageError('forbidden', 'Your role does not allow this')
    return member
  }

  async remove(teamId: string, userId: string): Promise<void> {
    const rows = unwrap(
      await this.#client
        .from('team_members')
        .delete()
        .eq('team_id', teamId)
        .eq('user_id', userId)
        .select('user_id'),
    )
    if (rows.length) return
    const visible = unwrapNullable(
      await this.#client
        .from('team_members')
        .select('user_id')
        .eq('team_id', teamId)
        .eq('user_id', userId)
        .maybeSingle(),
    )
    if (visible) throw new StorageError('forbidden', 'Your role does not allow this')
    throw notFound('Member', userId)
  }

  async leave(teamId: string): Promise<void> {
    await this.remove(teamId, await currentUserId(this.#client))
  }

  async transferOwnership(teamId: string, userId: string): Promise<void> {
    unwrapNullable(
      await this.#client.rpc('transfer_ownership', { team_id: teamId, user_id: userId }),
    )
  }
}
