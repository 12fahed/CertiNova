import { StorageError, invalid } from '../errors.ts'
import type { TeamRole, Timestamp } from '../types.ts'
import type { TeamClient } from './client.ts'
import { unwrap } from './errors.ts'
import { narrow, time, toRole } from './mappers.ts'

export type InviteRole = Exclude<TeamRole, 'owner'>
export type InviteStatus = 'pending' | 'expired' | 'revoked' | 'used'

const INVITE_ROLES: readonly InviteRole[] = ['admin', 'editor', 'viewer']
const INVITE_STATUSES: readonly InviteStatus[] = ['pending', 'expired', 'revoked', 'used']

export interface TeamInvite {
  id: string
  teamId: string
  role: InviteRole
  createdBy: string | null
  createdAt: Timestamp
  expiresAt: Timestamp
}

export interface CreatedInvite {
  invite: TeamInvite
  /** Goes in the invite link. Shown once: the server keeps only its hash. */
  token: string
}

export interface InvitePreview {
  teamId: string
  teamName: string
  role: InviteRole
  expiresAt: Timestamp
  status: InviteStatus
}

export interface InvitesService {
  /** Owners invite admins; owners and admins invite editors and viewers. Pending invites take a seat. */
  create(teamId: string, role: InviteRole): Promise<CreatedInvite>
  /** Not revoked, not used, not expired. Newest first. */
  listPending(teamId: string): Promise<TeamInvite[]>
  /** False when the invite was no longer pending. */
  revoke(inviteId: string): Promise<boolean>
  /** For the accept page. Signed-in users only. */
  preview(token: string): Promise<InvitePreview>
  /** Fails with `conflict` (`invite_expired`, `invite_revoked`, `invite_used`, `already_member`). */
  accept(token: string): Promise<{ teamId: string; role: TeamRole }>
}

function requireToken(token: unknown): string {
  if (typeof token !== 'string' || !/^[\w-]{20,100}$/.test(token)) {
    throw new StorageError('not-found', 'This invite does not exist', {
      reason: 'invite_not_found',
    })
  }
  return token
}

export class SupabaseInvites implements InvitesService {
  readonly #client: TeamClient

  constructor(client: TeamClient) {
    this.#client = client
  }

  async create(teamId: string, role: InviteRole): Promise<CreatedInvite> {
    if (!INVITE_ROLES.includes(role)) throw invalid('Invites are for admins, editors or viewers')
    const [row] = unwrap(await this.#client.rpc('create_invite', { team_id: teamId, role }))
    if (!row) throw new StorageError('internal', 'The invite was not created')
    const invite = unwrap(
      await this.#client.from('team_invites').select().eq('id', row.invite_id).single(),
    )
    return {
      token: row.token,
      invite: {
        id: invite.id,
        teamId: invite.team_id,
        role: narrow(invite.role, INVITE_ROLES, 'invite role'),
        createdBy: invite.created_by,
        createdAt: time(invite.created_at),
        expiresAt: time(invite.expires_at),
      },
    }
  }

  async listPending(teamId: string): Promise<TeamInvite[]> {
    const rows = unwrap(
      await this.#client
        .from('team_invites')
        .select()
        .eq('team_id', teamId)
        .is('revoked_at', null)
        .is('accepted_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    )
    return rows.map((row) => ({
      id: row.id,
      teamId: row.team_id,
      role: narrow(row.role, INVITE_ROLES, 'invite role'),
      createdBy: row.created_by,
      createdAt: time(row.created_at),
      expiresAt: time(row.expires_at),
    }))
  }

  async revoke(inviteId: string): Promise<boolean> {
    return unwrap(await this.#client.rpc('revoke_invite', { invite_id: inviteId })) === true
  }

  async preview(token: string): Promise<InvitePreview> {
    const [row] = unwrap(
      await this.#client.rpc('invite_preview', { token: requireToken(token) }),
      'Invite',
    )
    if (!row) throw new StorageError('not-found', 'This invite does not exist')
    return {
      teamId: row.team_id,
      teamName: row.team_name,
      role: narrow(row.role, INVITE_ROLES, 'invite role'),
      expiresAt: time(row.expires_at),
      status: narrow(row.status, INVITE_STATUSES, 'invite status'),
    }
  }

  async accept(token: string): Promise<{ teamId: string; role: TeamRole }> {
    const [row] = unwrap(
      await this.#client.rpc('accept_invite', { token: requireToken(token) }),
      'Invite',
    )
    if (!row) throw new StorageError('internal', 'The invite was not accepted')
    return { teamId: row.team_id, role: toRole(row.role) }
  }
}
