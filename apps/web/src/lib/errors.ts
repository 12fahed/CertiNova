import { StorageError, type TeamErrorReason } from '@certinova/storage'

const messages: Partial<Record<StorageError['code'], string>> = {
  'not-found': 'It no longer exists. It may have been deleted.',
  conflict: 'Something with that name already exists here.',
  'lock-lost': 'CertiNova is open in another tab.',
  closed: 'The database is closed. Reload the page.',
  'backup-invalid': 'This file is not a CertiNova backup, or it is damaged.',
  'backup-too-large': 'This backup is too large to import.',
  'backup-unsupported': 'This backup comes from a newer version of CertiNova.',
  // Team workspaces
  unauthenticated: 'You’re signed out. Sign in again to work in this team.',
  forbidden: 'Your role in this team doesn’t allow this.',
  offline: 'Can’t reach the server. Check your connection and try again.',
  locked: 'Someone else is editing this design.',
  'design-lock-lost': 'Someone else took over this design.',
  unsupported: 'This isn’t available in team workspaces yet.',
  limit: 'The team has reached one of its limits.',
}

const reasons: Partial<Record<TeamErrorReason, string>> = {
  member_limit:
    'The team is full: 10 members, counting pending invites. Remove someone or revoke an invite first.',
  storage_limit: 'The team has used its 200 MB of storage. Delete unused files or photos first.',
  recipient_row_limit:
    'The team has reached 50,000 recipient rows across its lists. Delete some rows first.',
  team_limit:
    'You already own 3 teams, the most one account can. Delete a team or hand one over first.',
  last_owner: 'A team always needs an owner. Make someone else an owner first, or delete the team.',
  project_has_batches:
    'This project has issued batches. Delete its batches first, or keep the project.',
  version_pinned: 'A batch uses this version, so it can’t be deleted.',
  folder_cycle: 'A folder can’t move into itself or one of its subfolders.',
  owns_shared_teams:
    'You’re the only owner of a team with other members. Make someone else an owner, or delete the team, first.',
  team_id_used:
    'This team can’t be created with that ID, because a deleted team used it. Try creating the team again.',
  invite_not_found: 'This invite link doesn’t work. Ask for a new one.',
  invite_expired: 'This invite has expired. Invites last 7 days. Ask for a new one.',
  invite_revoked: 'This invite was withdrawn. Ask for a new one.',
  invite_used: 'This invite was already used. Each link works once.',
  already_member: 'You’re already in this team.',
  invalid_role: 'People can be invited as admins, editors or viewers.',
}

/** A sentence for the user. Storage errors keep their code across the worker boundary. */
export function errorMessage(error: unknown): string {
  // Import errors (lib/recipients) are written for the user.
  if (error instanceof Error && error.name === 'ImportError') return error.message
  const reason = (error as { reason?: unknown } | null)?.reason
  if (typeof reason === 'string' && reason in reasons) {
    return reasons[reason as TeamErrorReason]!
  }
  const code = (error as { code?: unknown } | null)?.code
  if (code === 'limit' && typeof reason === 'string' && reason.startsWith('auth:')) {
    return 'Too many attempts. Wait a minute, then try again.'
  }
  if (typeof code === 'string' && code in messages) return messages[code as StorageError['code']]!
  if (error instanceof StorageError && error.code === 'invalid') return error.message
  return 'Something went wrong. Please try again.'
}

/** True for a `StorageError`-shaped error with this code. */
export function hasCode(error: unknown, code: StorageError['code']): boolean {
  return (error as { code?: unknown } | null)?.code === code
}
