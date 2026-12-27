import { ref, shallowRef } from 'vue'
import type { TeamRole } from '@certinova/storage'
import type {
  InviteRole,
  TeamInvite,
  TeamLimits,
  TeamMember,
  TeamServices,
  TeamUsage,
} from '@certinova/storage/supabase'

export type TeamAdminServices = Pick<TeamServices, 'members' | 'invites' | 'limits' | 'teams'>

export interface TeamAdminDeps {
  teamId: string
  services: TeamAdminServices
  /** Lists invites and usage only for owners and admins. */
  manages: () => boolean
  /** After the change, e.g. reload the workspace list. */
  onTeamChanged: () => Promise<void>
}

/** The members page: members, pending invites, usage, and what owners and admins change. */
export function createTeamAdmin(deps: TeamAdminDeps) {
  const { teamId, services } = deps
  const members = shallowRef<readonly TeamMember[]>([])
  const invites = shallowRef<readonly TeamInvite[]>([])
  const usage = shallowRef<TeamUsage | null>(null)
  const limits = shallowRef<TeamLimits | null>(null)
  const loading = ref(true)
  const error = shallowRef<unknown>(null)
  let latest = 0

  async function load(): Promise<void> {
    const run = ++latest
    try {
      const manages = deps.manages()
      const [nextMembers, nextInvites, nextUsage, nextLimits] = await Promise.all([
        services.members.list(teamId),
        manages ? services.invites.listPending(teamId) : Promise.resolve([]),
        services.limits.usage(teamId),
        services.limits.limits(),
      ])
      if (run !== latest) return
      members.value = nextMembers
      invites.value = nextInvites
      usage.value = nextUsage
      limits.value = nextLimits
      error.value = null
    } catch (failure) {
      if (run === latest) error.value = failure
    } finally {
      if (run === latest) loading.value = false
    }
  }

  async function then<T>(work: Promise<T>, teamChanged = false): Promise<T> {
    const result = await work
    await load()
    if (teamChanged) await deps.onTeamChanged()
    return result
  }

  return {
    members,
    invites,
    usage,
    limits,
    loading,
    error,
    load,
    setRole: (userId: string, role: TeamRole) =>
      then(services.members.setRole(teamId, userId, role), true),
    remove: (userId: string) => then(services.members.remove(teamId, userId)),
    transfer: (userId: string) => then(services.members.transferOwnership(teamId, userId), true),
    /** Leaves the team. The caller opens another workspace. */
    async leave(): Promise<void> {
      await services.members.leave(teamId)
      await deps.onTeamChanged()
    },
    /** The token comes back once: show the link now. */
    async createInvite(role: InviteRole): Promise<string> {
      const created = await then(services.invites.create(teamId, role))
      return created.token
    },
    revoke: (inviteId: string) => then(services.invites.revoke(inviteId)),
    rename: (name: string) => then(services.teams.rename(teamId, name), true),
    async deleteTeam(): Promise<void> {
      await services.teams.delete(teamId)
      await deps.onTeamChanged()
    },
  }
}

export type TeamAdmin = ReturnType<typeof createTeamAdmin>
