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
import type { ImportResult, Workspace } from '@certinova/storage'
import type { ReadyDatabase } from '@certinova/storage/web'
import { CURRENT_WORKSPACE, DEFAULT_WORKSPACE_NAME, PERSISTENCE_ASKED } from './settings-keys.ts'

/** The parts of an open database the app uses. The Node test driver fills the same shape. */
export type SessionDatabase = Pick<
  ReadyDatabase,
  'data' | 'local' | 'persisted' | 'requestPersistence' | 'storageEstimate'
>

export interface Session {
  readonly db: SessionDatabase
  readonly workspaces: ShallowRef<Workspace[]>
  readonly workspaceId: Ref<string | null>
  readonly workspace: ComputedRef<Workspace | null>
  /** Bumps after every write; queries refetch when it changes. */
  readonly revision: Ref<number>
  readonly persisted: Ref<boolean>
  init(): Promise<void>
  invalidate(): void
  selectWorkspace(id: string): Promise<void>
  refreshWorkspaces(): Promise<void>
  deleteWorkspace(id: string): Promise<void>
  importBackup(file: Blob): Promise<ImportResult>
  /** Asks the browser to keep the data. Call from a click. */
  requestPersistence(): Promise<boolean>
  /** Asks once per device, after the first thing the user creates. */
  requestPersistenceOnce(): Promise<void>
}

export const sessionKey: InjectionKey<Session> = Symbol('session')

export function createSession(db: SessionDatabase): Session {
  const { data } = db
  const workspaces = shallowRef<Workspace[]>([])
  const workspaceId = ref<string | null>(null)
  const revision = ref(0)
  const persisted = ref(db.persisted)

  const invalidate = (): void => {
    revision.value++
  }

  async function refreshWorkspaces(): Promise<void> {
    let list = await data.workspaces.list()
    if (list.length === 0) list = [await data.workspaces.create({ name: DEFAULT_WORKSPACE_NAME })]
    workspaces.value = list
  }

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

  return {
    db,
    workspaces,
    workspaceId,
    workspace: computed(() => workspaces.value.find((w) => w.id === workspaceId.value) ?? null),
    revision,
    persisted,
    invalidate,
    refreshWorkspaces,
    selectWorkspace,
    requestPersistence,

    async init() {
      await refreshWorkspaces()
      const saved = await data.settings.get(CURRENT_WORKSPACE)
      const known = workspaces.value.some((w) => w.id === saved)
      workspaceId.value = known && typeof saved === 'string' ? saved : workspaces.value[0]!.id
    },

    async deleteWorkspace(id) {
      await data.workspaces.delete(id)
      await refreshWorkspaces()
      if (workspaceId.value === id || !workspaces.value.some((w) => w.id === workspaceId.value)) {
        await selectWorkspace(workspaces.value[0]!.id)
      } else invalidate()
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
