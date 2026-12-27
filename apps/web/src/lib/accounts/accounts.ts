import type { WorkspaceContent } from '@certinova/storage'
import {
  LockKeeper,
  copyProjectToTeam,
  createTeamAuth,
  createTeamClient,
  createTeamServices,
  toStorageError,
  type CopyProjectOptions,
  type CopyProjectResult,
  type LockKeeperOptions,
  type TeamAuth,
  type TeamClient,
  type TeamServices,
} from '@certinova/storage/supabase'
import type { AuthState } from '../capabilities.ts'
import type { AccountsConfig } from './config.ts'

/** What the studio needs from a design lock keeper. */
export interface DesignLockKeeper {
  readonly held: boolean
  start(): Promise<unknown>
  stop(): Promise<void>
}

/**
 * The Supabase client and what is built on it. Main thread only. This module is the one place
 * that loads supabase-js, so the rest of the app imports only its types.
 */
export interface Accounts {
  readonly client: TeamClient
  readonly auth: TeamAuth
  readonly services: TeamServices
  keepLock(designId: string, options: LockKeeperOptions): DesignLockKeeper
  copyProject(
    source: WorkspaceContent,
    projectId: string,
    teamId: string,
    options?: CopyProjectOptions,
  ): Promise<CopyProjectResult>
  /** Live design locks of a team: design ID to the holder's user ID. */
  liveLocks(teamId: string): Promise<Map<string, string>>
  /** Changes the name teammates see, in the profile and the auth metadata. */
  setDisplayName(name: string): Promise<void>
  /** The signed-in user's access token for the directory, or null. */
  accessToken(): Promise<string | null>
}

export function startAccounts(config: AccountsConfig): Accounts {
  const client = createTeamClient({ url: config.url, anonKey: config.anonKey })
  const auth = createTeamAuth(client)
  const services = createTeamServices(client)
  return {
    client,
    auth,
    services,
    keepLock: (designId, options) => new LockKeeper(services.locks, designId, options),
    copyProject: (source, projectId, teamId, options) =>
      copyProjectToTeam(source, projectId, services, teamId, options),
    async liveLocks(teamId) {
      const { data, error } = await client
        .from('design_locks')
        .select('design_id, holder')
        .eq('team_id', teamId)
        .gt('expires_at', new Date().toISOString())
      if (error) throw toStorageError(error)
      return new Map(data.map((row) => [row.design_id, row.holder]))
    },
    async accessToken() {
      const { data } = await client.auth.getSession()
      return data.session?.access_token ?? null
    },
    async setDisplayName(name) {
      const id = auth.user.value?.id
      if (!id) throw toStorageError({ code: 'CN000' })
      const profile = await client.from('profiles').update({ display_name: name }).eq('id', id)
      if (profile.error) throw toStorageError(profile.error)
      const updated = await client.auth.updateUser({ data: { full_name: name } })
      if (updated.error) throw toStorageError(updated.error)
    },
  }
}

/** Mirrors the signed-in user into the capabilities' auth state. Returns the unsubscribe. */
export function followAuthState(auth: TeamAuth, target: { value: AuthState }): () => void {
  const sync = () => {
    target.value = auth.user.value ? 'signed-in' : 'signed-out'
  }
  sync()
  return auth.user.subscribe(sync)
}
