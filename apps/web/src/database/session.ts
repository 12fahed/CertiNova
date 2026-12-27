import {
  computed,
  inject,
  provide,
  ref,
  shallowRef,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import {
  createWorkspaceRouter,
  type DataSource,
  type ImportResult,
  type TeamDirectory,
  type Workspace,
  type WorkspaceKind,
} from '@certinova/storage'
import type { ReadyDatabase } from '@certinova/storage/web'
import { observeErrors } from '@/lib/teams/observe.ts'
import { CURRENT_WORKSPACE, DEFAULT_WORKSPACE_NAME, PERSISTENCE_ASKED } from './settings-keys.ts'

/** The parts of an open database the app uses. The Node test driver fills the same shape. */
export type SessionDatabase = Pick<
  ReadyDatabase,
  'data' | 'local' | 'persisted' | 'requestPersistence' | 'storageEstimate'
>

export interface Session {
  /** `db.data` routes personal workspaces to the device and teams to the server. */
  readonly db: SessionDatabase
  /** The device database alone, for backups, retention and copies out of personal workspaces. */
  readonly device: DataSource
  readonly workspaces: ShallowRef<Workspace[]>
  readonly workspaceId: Ref<string | null>
  readonly workspace: ComputedRef<Workspace | null>
  readonly kind: ComputedRef<WorkspaceKind>
  /** Bumps after every write; queries refetch when it changes. */
  readonly revision: Ref<number>
  readonly persisted: Ref<boolean>
  init(): Promise<void>
  invalidate(): void
  selectWorkspace(id: string): Promise<void>
  refreshWorkspaces(): Promise<void>
  deleteWorkspace(id: string): Promise<void>
  /** Opens the first personal workspace, e.g. after signing out. */
  selectPersonal(): Promise<void>
  /** Hears every failed data call, e.g. to notice the server is unreachable. */
  onDataError(listener: (error: unknown) => void): () => void
  importBackup(file: Blob): Promise<ImportResult>
  /** Asks the browser to keep the data. Call from a click. */
  requestPersistence(): Promise<boolean>
  /** Asks once per device, after the first thing the user creates. */
  requestPersistenceOnce(): Promise<void>
}

export const sessionKey: InjectionKey<Session> = Symbol('session')

export interface SessionOptions {
  /** Team workspaces: the signed-in user's teams, or null. Without it, everything is local. */
  teams?: () => TeamDirectory | null
  /** Awaited before the first workspace list, e.g. reading the saved sign-in. */
  beforeInit?: () => Promise<unknown>
}

const isPersonal = (workspace: Workspace) => workspace.kind !== 'team'

function routedDatabase(
  db: SessionDatabase,
  teams: () => TeamDirectory | null,
  current: () => string | null,
  onError: (error: unknown) => void,
): SessionDatabase {
  return {
    data: observeErrors(createWorkspaceRouter({ local: db.data, teams, current }), onError),
    local: db.local,
    get persisted() {
      return db.persisted
    },
    requestPersistence: () => db.requestPersistence(),
    storageEstimate: () => db.storageEstimate(),
  }
}

export function createSession(source: SessionDatabase, options: SessionOptions = {}): Session {
  const workspaceId = ref<string | null>(null)
  const errorListeners = new Set<(error: unknown) => void>()
  const db = options.teams
    ? routedDatabase(
        source,
        options.teams,
        () => workspaceId.value,
        (error) => errorListeners.forEach((listener) => listener(error)),
      )
    : source
  const { data } = db
  const workspaces = shallowRef<Workspace[]>([])
  const revision = ref(0)
  const persisted = ref(db.persisted)

  const invalidate = (): void => {
    revision.value++
  }

  async function refreshWorkspaces(): Promise<void> {
    let list = await data.workspaces.list()
    if (!list.some(isPersonal)) {
      list = [await data.workspaces.create({ name: DEFAULT_WORKSPACE_NAME }), ...list]
    }
    workspaces.value = list
  }

  const firstPersonal = (): string => workspaces.value.find(isPersonal)!.id

  async function selectWorkspace(id: string): Promise<void> {
    workspaceId.value = id
    await data.settings.set(CURRENT_WORKSPACE, id)
    invalidate()
  }

  async function requestPersistence(): Promise<boolean> {
    persisted.value = await db.requestPersistence()
    await data.settings.set(PERSISTENCE_ASKED, true)
    return persisted.value
  }

  const workspace = computed(() => workspaces.value.find((w) => w.id === workspaceId.value) ?? null)

  return {
    db,
    device: source.data,
    workspaces,
    workspaceId,
    workspace,
    kind: computed(() => workspace.value?.kind ?? 'personal'),
    revision,
    persisted,
    invalidate,
    refreshWorkspaces,
    selectWorkspace,
    requestPersistence,

    async init() {
      await options.beforeInit?.()
      await refreshWorkspaces()
      const saved = await data.settings.get(CURRENT_WORKSPACE)
      const known = workspaces.value.some((w) => w.id === saved)
      workspaceId.value = known && typeof saved === 'string' ? saved : firstPersonal()
    },

    async deleteWorkspace(id) {
      await data.workspaces.delete(id)
      await refreshWorkspaces()
      if (workspaceId.value === id || !workspaces.value.some((w) => w.id === workspaceId.value)) {
        await selectWorkspace(firstPersonal())
      } else invalidate()
    },

    async selectPersonal() {
      await selectWorkspace(firstPersonal())
    },

    onDataError(listener) {
      errorListeners.add(listener)
      return () => errorListeners.delete(listener)
    },

    async importBackup(file) {
      const result = await db.local.backup.importWorkspace(file)
      await refreshWorkspaces()
      await selectWorkspace(result.workspaceId)
      return result
    },

    async requestPersistenceOnce() {
      if (persisted.value) return
      if ((await data.settings.get(PERSISTENCE_ASKED)) === true) return
      await requestPersistence()
    },
  }
}

export function provideSession(session: Session): void {
  provide(sessionKey, session)
}

export function useSession(): Session {
  const session = inject(sessionKey, null)
  if (!session) throw new Error('useSession() needs an open database')
  return session
}
