import type { TeamRole, WorkspaceKind } from '@certinova/storage'

/** What the open workspace lets this person do, with a short reason when it does not. */
export interface WorkspaceAccess {
  readonly kind: WorkspaceKind
  readonly role: TeamRole | null
  readonly offline: boolean
  /** Create, rename, delete and edit content. */
  readonly canEdit: boolean
  /** Write batches. */
  readonly canIssue: boolean
  /** Sign verifiable certificates and manage the team's keys, domains and designs. Teams only. */
  readonly canSign: boolean
  /** Invite, change roles, rename the team. */
  readonly canManage: boolean
  readonly isOwner: boolean
  /** Why editing is off. Null when it is on. */
  readonly readOnlyReason: string | null
  /** Why issuing is off. Null when it is on. */
  readonly issueReason: string | null
}

export const VIEWER_REASON =
  'You’re a viewer in this team, so you can look but not change anything.'
export const OFFLINE_REASON =
  'You’re offline. Team work is read-only until the connection is back. Personal workspaces still work.'
export const ISSUE_REASON =
  'Only owners and admins issue certificates in a team. You can still run a test export.'

export const personalAccess: WorkspaceAccess = Object.freeze({
  kind: 'personal',
  role: null,
  offline: false,
  canEdit: true,
  canIssue: true,
  canSign: false,
  canManage: false,
  isOwner: false,
  readOnlyReason: null,
  issueReason: null,
})

export function workspaceAccess(input: {
  kind: WorkspaceKind
  role: TeamRole | null
  offline: boolean
}): WorkspaceAccess {
  if (input.kind === 'personal') return personalAccess
  const role = input.role ?? 'viewer'
  const writer = role !== 'viewer'
  const issuer = role === 'owner' || role === 'admin'
  const readOnlyReason = input.offline ? OFFLINE_REASON : writer ? null : VIEWER_REASON
  return Object.freeze({
    kind: 'team',
    role,
    offline: input.offline,
    canEdit: writer && !input.offline,
    canIssue: issuer && !input.offline,
    canSign: issuer && !input.offline,
    canManage: issuer && !input.offline,
    isOwner: role === 'owner',
    readOnlyReason,
    issueReason: input.offline ? OFFLINE_REASON : issuer ? null : ISSUE_REASON,
  })
}
