import type { TeamDirectory } from '../routing.ts'
import { SupabaseAccount, type AccountService } from './account.ts'
import { createChangeFeed, type ChangeFeed, type ChangeFeedOptions } from './changes.ts'
import type { TeamClient } from './client.ts'
import { createTeamContent, type TeamContent } from './content.ts'
import { SupabaseInvites, type InvitesService } from './invites.ts'
import { SupabaseLimits, type LimitsService } from './limits.ts'
import { SupabaseDesignLocks, type DesignLocksService } from './locks.ts'
import { SupabaseMembers, type MembersService } from './members.ts'
import { SupabaseTeams, teamWorkspace, type TeamsService } from './teams.ts'

/** Everything about teams, on one Supabase client. Create it once, on the main thread. */
export interface TeamServices {
  readonly client: TeamClient
  readonly teams: TeamsService
  readonly members: MembersService
  readonly invites: InvitesService
  readonly limits: LimitsService
  readonly locks: DesignLocksService
  /** The signed-in account itself: deleting it. */
  readonly account: AccountService
  readonly changes: ChangeFeed
  /** One team's content as DataSource repositories. Cached per team. */
  content(teamId: string): TeamContent
  /** For `createWorkspaceRouter({ teams })`. */
  readonly directory: TeamDirectory
}

export interface TeamServicesOptions {
  changes?: ChangeFeedOptions
}

export function createTeamServices(
  client: TeamClient,
  options: TeamServicesOptions = {},
): TeamServices {
  const teams = new SupabaseTeams(client)
  const contents = new Map<string, TeamContent>()
  const content = (teamId: string): TeamContent => {
    let found = contents.get(teamId)
    if (!found) {
      found = createTeamContent(client, teamId)
      contents.set(teamId, found)
    }
    return found
  }
  return {
    client,
    teams,
    members: new SupabaseMembers(client),
    invites: new SupabaseInvites(client),
    limits: new SupabaseLimits(client),
    locks: new SupabaseDesignLocks(client),
    account: new SupabaseAccount(client),
    changes: createChangeFeed(client, options.changes),
    content,
    directory: {
      list: async () => (await teams.list()).map(teamWorkspace),
      rename: async (teamId, name) => teamWorkspace(await teams.rename(teamId, name)),
      delete: async (teamId) => {
        await teams.delete(teamId)
        contents.delete(teamId)
      },
      content,
    },
  }
}
