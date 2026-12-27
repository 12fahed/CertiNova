import {
  computed,
  inject,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import type { Workspace } from '@certinova/storage'
import type { ConnectionStatus, TeamChange, TeamMember } from '@certinova/storage/supabase'
import type { Session } from '@/database/session.ts'
import { hasCode } from '@/lib/errors.ts'
import { personalAccess, workspaceAccess, type WorkspaceAccess } from '@/lib/teams/access.ts'
import { createChangeBatcher, effectsOf, type ChangeEffects } from '@/lib/teams/change-batcher.ts'
import type { AccountsContext } from '../accounts/useAccounts.ts'

export type ChangeListener = (changes: readonly TeamChange[], effects: ChangeEffects) => void

/** The open team workspace: role, members, live changes and the connection. */
export interface TeamWorkspace {
  /** The open workspace when it is a team, else null. */
  readonly team: ComputedRef<Workspace | null>
  readonly access: ComputedRef<WorkspaceAccess>
  readonly connection: Ref<ConnectionStatus>
  /** A team is open and the server cannot be reached. */
  readonly offline: ComputedRef<boolean>
  readonly members: ShallowRef<readonly TeamMember[]>
  /** Live design locks: design ID to the holder's user ID. */
  readonly locks: ShallowRef<ReadonlyMap<string, string>>
  readonly userId: ComputedRef<string | null>
  /** "Meera Kapoor", or the email, or "A teammate". */
  memberName(userId: string): string
  /** Changes in the open team, after the debounce. */
  onChanges(listener: ChangeListener): () => void
  reloadMembers(): Promise<void>
  reloadLocks(): Promise<void>
  dispose(): void
}

export const teamWorkspaceKey: InjectionKey<TeamWorkspace> = Symbol('team-workspace')

export interface TeamWorkspaceOptions {
  /** Wait after the last change before reloading. */
  debounceMs?: number
  /** How often to check the server again after a failed call. */
  probeMs?: number
}

export function createTeamWorkspace(
  session: Session,
  accounts: AccountsContext | null,
  options: TeamWorkspaceOptions = {},
): TeamWorkspace {
  const connection = ref<ConnectionStatus>('online')
  const unreachable = ref(false)
  const members = shallowRef<readonly TeamMember[]>([])
  const locks = shallowRef<ReadonlyMap<string, string>>(new Map())
  const listeners = new Set<ChangeListener>()
  const stops: (() => void)[] = []

  const services = () => (accounts?.user.value ? (accounts.accounts.value?.services ?? null) : null)
  const team = computed(() => {
    const workspace = session.workspace.value
    return workspace?.kind === 'team' && accounts?.user.value ? workspace : null
  })
  const teamId = computed(() => team.value?.id ?? null)
  const offline = computed(
    () => team.value !== null && (connection.value === 'offline' || unreachable.value),
  )
  const access = computed(() =>
    team.value
      ? workspaceAccess({ kind: 'team', role: team.value.role ?? null, offline: offline.value })
      : personalAccess,
  )

  async function reloadMembers(): Promise<void> {
    const id = teamId.value
    const target = services()
    if (!id || !target) {
      members.value = []
      return
    }
    try {
      const list = await target.members.list(id)
      if (teamId.value === id) members.value = list
    } catch (error) {
      noteError(error)
    }
  }

  async function reloadLocks(): Promise<void> {
    const id = teamId.value
    const loaded = accounts?.accounts.value
    if (!id || !loaded || !accounts?.user.value) {
      locks.value = new Map()
      return
    }
    try {
      const live = await loaded.liveLocks(id)
      if (teamId.value === id) locks.value = live
    } catch (error) {
      noteError(error)
    }
  }

  async function applyWorkspaces(): Promise<void> {
    try {
      await session.refreshWorkspaces()
    } catch {
      return
    }
    // Removed from the team, or it was deleted.
    if (!session.workspace.value) await session.selectPersonal()
  }

  const batcher = createChangeBatcher((changes) => {
    const effects = effectsOf(changes)
    if (effects.content) session.invalidate()
    if (effects.workspaces) void applyWorkspaces()
    if (effects.members) void reloadMembers()
    if (effects.locks) void reloadLocks()
    for (const listener of [...listeners]) listener(changes, effects)
  }, options.debounceMs)

  // The server could not be reached: check again until it answers.
  let probe: ReturnType<typeof setInterval> | undefined
  function noteError(error: unknown): void {
    if (!hasCode(error, 'offline') || unreachable.value) return
    unreachable.value = true
    probe = setInterval(() => {
      const target = services()
      if (!target) return
      target.teams.list().then(
        () => {
          clearInterval(probe)
          unreachable.value = false
          session.invalidate()
        },
        () => undefined,
      )
    }, options.probeMs ?? 10_000)
  }
  stops.push(session.onDataError(noteError))

  // Follow the change feed's connection status once the Supabase chunk is in.
  if (accounts) {
    stops.push(
      watch(
        accounts.accounts,
        (loaded, _old, onCleanup) => {
          if (!loaded) return
          const status = loaded.services.changes.status
          connection.value = status.value
          onCleanup(status.subscribe((next) => (connection.value = next)))
        },
        { immediate: true },
      ),
    )
  }

  // One subscription for the open team; reloads members and locks on every switch.
  stops.push(
    watch(
      [teamId, () => accounts?.accounts.value ?? null],
      ([id], _old, onCleanup) => {
        members.value = []
        locks.value = new Map()
        const target = services()
        if (!id || !target) return
        void reloadMembers()
        void reloadLocks()
        onCleanup(target.changes.subscribe(id, (change) => batcher.push(change)))
      },
      { immediate: true },
    ),
  )

  const userId = computed(() => accounts?.user.value?.id ?? null)

  return {
    team,
    access,
    connection,
    offline,
    members,
    locks,
    userId,
    memberName(id) {
      const member = members.value.find((item) => item.userId === id)
      return member?.name?.trim() || member?.email || 'A teammate'
    },
    onChanges(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    reloadMembers,
    reloadLocks,
    dispose() {
      batcher.dispose()
      clearInterval(probe)
      for (const stop of stops) stop()
      listeners.clear()
    },
  }
}

export function provideTeamWorkspace(team: TeamWorkspace): void {
  provide(teamWorkspaceKey, team)
}

/** Null outside a session, e.g. in tests that mount one page. */
export function useTeamWorkspace(): TeamWorkspace | null {
  return inject(teamWorkspaceKey, null)
}

/** What the open workspace allows. Personal workspaces (and builds without teams) allow all. */
export function useWorkspaceAccess(): ComputedRef<WorkspaceAccess> {
  const team = useTeamWorkspace()
  return team ? team.access : computed(() => personalAccess)
}
