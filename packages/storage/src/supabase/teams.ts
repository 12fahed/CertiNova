import { StorageError, notFound } from '../errors.ts'
import { uuidv7 } from '../ids.ts'
import { requireName } from '../sqlite/context.ts'
import type { TeamRole, Timestamp, Workspace } from '../types.ts'
import { FILES_BUCKET, type TeamClient } from './client.ts'
import { toStorageError, unwrap, unwrapNullable } from './errors.ts'
import { time, toRole } from './mappers.ts'

export const MAX_TEAM_NAME_LENGTH = 100

export interface Team {
  id: string
  name: string
  /** The signed-in user's role. */
  role: TeamRole
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface TeamsService {
  /** The signed-in user's teams, oldest first. */
  list(): Promise<Team[]>
  /** Fails with `limit` (`team_limit`) when the user already owns 3 teams. */
  create(name: string): Promise<Team>
  /** Owners and admins. */
  rename(teamId: string, name: string): Promise<Team>
  /** Owners only. Removes the team's files from Storage first, then the team. */
  delete(teamId: string): Promise<void>
}

/** A team as a workspace in the app's list. */
export function teamWorkspace(team: Team): Workspace {
  return { ...team, kind: 'team' }
}

/** The signed-in user's ID, from the local session. */
export async function currentUserId(client: TeamClient): Promise<string> {
  const { data, error } = await client.auth.getSession()
  if (error) throw toStorageError(error)
  const id = data.session?.user.id
  if (!id)
    throw new StorageError('unauthenticated', 'Sign in first', { reason: 'not_authenticated' })
  return id
}

function teamName(name: string): string {
  const value = requireName(name)
  if (value.length > MAX_TEAM_NAME_LENGTH) {
    throw new StorageError('invalid', `Name is longer than ${MAX_TEAM_NAME_LENGTH}`)
  }
  return value
}

export class SupabaseTeams implements TeamsService {
  readonly #client: TeamClient

  constructor(client: TeamClient) {
    this.#client = client
  }

  async list(): Promise<Team[]> {
    const userId = await currentUserId(this.#client)
    const rows = unwrap(
      await this.#client
        .from('team_members')
        .select('role, team:teams!inner(id, name, created_at, updated_at)')
        .eq('user_id', userId),
    )
    return rows
      .map((row) => ({
        id: row.team.id,
        name: row.team.name,
        role: toRole(row.role),
        createdAt: time(row.team.created_at),
        updatedAt: time(row.team.updated_at),
      }))
      .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  }

  async create(name: string): Promise<Team> {
    const row = unwrap(
      await this.#client.rpc('create_team', { name: teamName(name), id: uuidv7() }),
    )
    return {
      id: row.id,
      name: row.name,
      role: 'owner',
      createdAt: time(row.created_at),
      updatedAt: time(row.updated_at),
    }
  }

  async rename(teamId: string, name: string): Promise<Team> {
    const rows = unwrap(
      await this.#client
        .from('teams')
        .update({ name: teamName(name) })
        .eq('id', teamId)
        .select(),
    )
    const team = (await this.list()).find((item) => item.id === teamId)
    if (!rows[0]) {
      if (team) throw new StorageError('forbidden', 'Only owners and admins rename the team')
      throw notFound('Team', teamId)
    }
    if (!team) throw notFound('Team', teamId)
    return team
  }

  async delete(teamId: string): Promise<void> {
    const team = (await this.list()).find((item) => item.id === teamId)
    if (!team) throw notFound('Team', teamId)
    if (team.role !== 'owner') {
      throw new StorageError('forbidden', 'Only an owner deletes the team', { reason: 'forbidden' })
    }
    // The database cannot remove Storage objects: delete them before the team.
    await removeTeamObjects(this.#client, teamId)
    unwrapNullable(await this.#client.from('teams').delete().eq('id', teamId))
  }
}

/** Removes every object under `<teamId>/`. Owners may delete any object of their team. */
export async function removeTeamObjects(client: TeamClient, teamId: string): Promise<void> {
  const bucket = client.storage.from(FILES_BUCKET)
  for (;;) {
    const { data, error } = await bucket.list(teamId, { limit: 1000 })
    if (error) throw toStorageError(error)
    const names = data.filter((item) => item.id !== null).map((item) => `${teamId}/${item.name}`)
    if (!names.length) return
    const removed = await bucket.remove(names)
    if (removed.error) throw toStorageError(removed.error)
    if (!removed.data.length) {
      throw new StorageError('forbidden', 'The team’s files could not be removed')
    }
  }
}
