import { inject, provide, shallowRef, type InjectionKey, type ShallowRef } from 'vue'

export interface NamedItem {
  id: string
  name: string
}

export type WorkspaceDialog =
  | { kind: 'new-project'; folderId: string | null }
  | { kind: 'new-folder'; parentId: string | null }
  | { kind: 'rename-project'; item: NamedItem }
  | { kind: 'rename-folder'; item: NamedItem }
  | { kind: 'delete-project'; item: NamedItem }
  | { kind: 'delete-folder'; item: NamedItem }
  | { kind: 'new-design'; projectId: string }
  | { kind: 'rename-design'; item: NamedItem }
  | { kind: 'delete-design'; item: NamedItem }
  | { kind: 'new-list'; projectId: string }
  | { kind: 'rename-list'; item: NamedItem }
  | { kind: 'delete-list'; item: NamedItem }
  | { kind: 'new-team' }
  | { kind: 'copy-to-team'; item: NamedItem }

export interface WorkspaceDialogs {
  readonly current: ShallowRef<WorkspaceDialog | null>
  open(dialog: WorkspaceDialog): void
  close(): void
}

const key: InjectionKey<WorkspaceDialogs> = Symbol('workspace-dialogs')

/** One place that opens the create, rename and delete dialogs, from any page or the sidebar. */
export function createWorkspaceDialogs(): WorkspaceDialogs {
  const current = shallowRef<WorkspaceDialog | null>(null)
  return {
    current,
    open: (dialog) => {
      current.value = dialog
    },
    close: () => {
      current.value = null
    },
  }
}

export function provideWorkspaceDialogs(dialogs: WorkspaceDialogs): void {
  provide(key, dialogs)
}

export function useWorkspaceDialogs(): WorkspaceDialogs {
  const dialogs = inject(key, null)
  if (!dialogs) throw new Error('useWorkspaceDialogs() needs an open database')
  return dialogs
}

/** Null outside a session, e.g. in tests that mount one page. */
export function useOptionalWorkspaceDialogs(): WorkspaceDialogs | null {
  return inject(key, null)
}
