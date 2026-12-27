import type { TeamRole } from '@certinova/storage'
import type { BadgeTone } from '@/components/ui/badge/index.ts'

export const ROLE_ORDER: readonly TeamRole[] = ['owner', 'admin', 'editor', 'viewer']

export const roleLabels: Record<TeamRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
}

export const roleTones: Record<TeamRole, BadgeTone> = {
  owner: 'brand',
  admin: 'info',
  editor: 'good',
  viewer: 'neutral',
}

/** What each role may do, in one line, for pickers. */
export const roleDescriptions: Record<TeamRole, string> = {
  owner: 'Everything, including deleting the team',
  admin: 'Edit, issue, and manage editors and viewers',
  editor: 'Edit designs and recipient lists, but not issue',
  viewer: 'Look at everything, change nothing',
}

export type InviteRole = Exclude<TeamRole, 'owner'>

const managesAdmins = (actor: TeamRole) => actor === 'owner'
const manages = (actor: TeamRole) => actor === 'owner' || actor === 'admin'

/** Roles `actor` may invite people as. */
export function inviteRoles(actor: TeamRole | null): InviteRole[] {
  if (actor === 'owner') return ['admin', 'editor', 'viewer']
  if (actor === 'admin') return ['editor', 'viewer']
  return []
}

/** Whether `actor` may change or remove a member who has `target`. Admins manage editors and viewers. */
export function canManageMember(actor: TeamRole | null, target: TeamRole): boolean {
  if (!actor || !manages(actor)) return false
  if (target === 'owner' || target === 'admin') return managesAdmins(actor)
  return true
}

/** Roles `actor` may give a member who now has `target`, the current one included. */
export function assignableRoles(actor: TeamRole | null, target: TeamRole): TeamRole[] {
  if (!canManageMember(actor, target)) return [target]
  return actor === 'owner' ? [...ROLE_ORDER] : ['editor', 'viewer']
}

/** Only owners hand the team over, to someone who is not an owner yet. */
export function canTransferTo(actor: TeamRole | null, target: TeamRole): boolean {
  return actor === 'owner' && target !== 'owner'
}
