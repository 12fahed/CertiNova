import {
  inject,
  provide,
  ref,
  shallowRef,
  watch,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import type { Folder, Project } from '@certinova/storage'
import type { Session } from './session.ts'

/** Folders and projects of the open workspace, shared by the sidebar and the pages. */
export interface WorkspaceContents {
  readonly folders: ShallowRef<Folder[]>
  readonly projects: ShallowRef<Project[]>
  /** True once the current workspace has loaded at least once. */
  readonly loaded: Ref<boolean>
  readonly error: ShallowRef<unknown>
}

export const contentsKey: InjectionKey<WorkspaceContents> = Symbol('workspace-contents')

export function createWorkspaceContents(session: Session): WorkspaceContents {
  const { data } = session.db
  const folders = shallowRef<Folder[]>([])
  const projects = shallowRef<Project[]>([])
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  let latest = 0
  let loadedFor: string | null = null

  watch(
    [session.workspaceId, session.revision],
    async ([workspaceId]) => {
      const run = ++latest
      if (workspaceId !== loadedFor) loaded.value = false
      if (!workspaceId) return
      try {
        const [nextFolders, nextProjects] = await Promise.all([
          data.folders.list(workspaceId),
          data.projects.list(workspaceId),
        ])
        if (run !== latest) return
        folders.value = nextFolders
        projects.value = nextProjects
        error.value = null
      } catch (failure) {
        if (run === latest) error.value = failure
      } finally {
        if (run === latest) {
          loaded.value = true
          loadedFor = workspaceId
        }
      }
    },
    { immediate: true },
  )

  return { folders, projects, loaded, error }
}

export function provideWorkspaceContents(contents: WorkspaceContents): void {
  provide(contentsKey, contents)
}

export function useWorkspaceContents(): WorkspaceContents {
  const contents = inject(contentsKey, null)
  if (!contents) throw new Error('useWorkspaceContents() needs an open database')
  return contents
}
