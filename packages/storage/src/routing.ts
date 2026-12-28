import {
  DATA_SOURCE_METHODS,
  type DataSource,
  type WorkspaceContent,
  type WorkspacesRepository,
} from './data-source.ts'
import { StorageError } from './errors.ts'
import type { Workspace, WorkspaceKind } from './types.ts'

/** The signed-in user's team workspaces. The Supabase adapter implements it. */
export interface TeamDirectory {
  /** Teams as workspaces: `kind: 'team'` with the user's `role`. */
  list(): Promise<Workspace[]>
  rename(teamId: string, name: string): Promise<Workspace>
  delete(teamId: string): Promise<void>
  content(teamId: string): WorkspaceContent
}

export interface WorkspaceRouterOptions {
  /** The device database: personal workspaces, global settings and usage data. */
  local: DataSource
  /** The team directory while signed in, else null. Read on every call. */
  teams: () => TeamDirectory | null
  /** The workspace the app shows. Calls by entity ID (a design, a list…) go to its source. */
  current: () => string | null
}

export interface RoutedDataSource extends DataSource {
  /** The content of one workspace, whatever its kind. */
  content(workspaceId: string): WorkspaceContent
  /** `team` for a team the last `workspaces.list()` returned, else `personal`. */
  kindOf(workspaceId: string): WorkspaceKind
}

type Args = readonly unknown[]
type Pick = (args: Args) => string | null | undefined

const first: Pick = (args) => args[0] as string
const inInput: Pick = (args) => (args[0] as { workspaceId?: string } | undefined)?.workspaceId

/**
 * Which argument names the workspace. Methods not listed take an entity ID and go to the current
 * workspace. Settings without a workspace ID are global and stay on the device.
 */
const WORKSPACE_ARGUMENT: { [K in keyof WorkspaceContent]?: Record<string, Pick> } = {
  folders: { list: first, create: inInput },
  projects: { list: first, create: inInput },
  assets: { list: first, create: inInput },
  keys: { list: first, create: inInput },
  settings: {
    get: (args) => (args[1] as string | null | undefined) ?? null,
    set: (args) => (args[2] as string | null | undefined) ?? null,
    delete: (args) => (args[1] as string | null | undefined) ?? null,
    list: (args) => (args[0] as string | null | undefined) ?? null,
  },
}

const DEVICE_ONLY = new Set(['workspaces', 'outbox', 'usage'])

const CONTENT_REPOSITORIES = Object.keys(DATA_SOURCE_METHODS).filter(
  (name) => !DEVICE_ONLY.has(name),
) as (keyof WorkspaceContent)[]

/**
 * One `DataSource` for the app: personal workspaces in SQLite, team workspaces in Supabase.
 * A call goes by the workspace ID it names, or else by the current workspace.
 */
export function createWorkspaceRouter(options: WorkspaceRouterOptions): RoutedDataSource {
  const { local } = options
  let teamIds = new Set<string>()
  let cachedTeams: Workspace[] = []

  const kindOf = (workspaceId: string): WorkspaceKind =>
    teamIds.has(workspaceId) ? 'team' : 'personal'

  const directory = (): TeamDirectory => {
    const teams = options.teams()
    if (!teams) {
      throw new StorageError('unauthenticated', 'Sign in to open team workspaces', {
        reason: 'not_authenticated',
      })
    }
    return teams
  }

  const content = (workspaceId: string | null): WorkspaceContent =>
    workspaceId !== null && kindOf(workspaceId) === 'team'
      ? directory().content(workspaceId)
      : local

  const workspaces: WorkspacesRepository = {
    async list() {
      const personal = (await local.workspaces.list()).map((workspace): Workspace => ({
        ...workspace,
        kind: 'personal',
      }))
      const teams = options.teams()
      if (!teams) {
        teamIds = new Set()
        cachedTeams = []
      } else {
        try {
          cachedTeams = await teams.list()
          teamIds = new Set(cachedTeams.map((team) => team.id))
        } catch (error) {
          // Offline: keep showing the teams we knew.
          if (!(error instanceof StorageError) || error.code !== 'offline') throw error
        }
      }
      return [...personal, ...cachedTeams]
    },
    async get(id) {
      if (kindOf(id) === 'team') return cachedTeams.find((team) => team.id === id) ?? null
      const workspace = await local.workspaces.get(id)
      return workspace && { ...workspace, kind: 'personal' }
    },
    async create(input) {
      return { ...(await local.workspaces.create(input)), kind: 'personal' }
    },
    async rename(id, name) {
      if (kindOf(id) !== 'team')
        return { ...(await local.workspaces.rename(id, name)), kind: 'personal' }
      const renamed = await directory().rename(id, name)
      cachedTeams = cachedTeams.map((team) => (team.id === id ? renamed : team))
      return renamed
    },
    async delete(id) {
      if (kindOf(id) !== 'team') return local.workspaces.delete(id)
      await directory().delete(id)
      cachedTeams = cachedTeams.filter((team) => team.id !== id)
      teamIds.delete(id)
    },
  }

  const routed: Record<string, unknown> = {
    workspaces: Object.freeze(workspaces),
    outbox: local.outbox,
    usage: local.usage,
  }
  for (const name of CONTENT_REPOSITORIES) {
    const picks = WORKSPACE_ARGUMENT[name] ?? {}
    const repository: Record<string, (...args: unknown[]) => Promise<unknown>> = {}
    for (const method of DATA_SOURCE_METHODS[name]) {
      const pick = picks[method]
      repository[method] = (...args) => {
        try {
          const workspaceId = pick ? (pick(args) ?? null) : options.current()
          const target = content(workspaceId)[name] as unknown as Record<
            string,
            (...args: unknown[]) => Promise<unknown>
          >
          return target[method]!(...args)
        } catch (error) {
          return Promise.reject(error)
        }
      }
    }
    routed[name] = Object.freeze(repository)
  }

  return Object.freeze({
    ...(routed as unknown as DataSource),
    content: (workspaceId: string) => content(workspaceId),
    kindOf,
  })
}
