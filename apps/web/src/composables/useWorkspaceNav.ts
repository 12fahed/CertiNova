import { computed, type ComputedRef } from 'vue'
import type { Workspace } from '@certinova/storage'
import type { FolderNode, WorkspaceSummary } from '@/components/workspace/types.ts'
import { useWorkspaceContents } from '@/database/contents.ts'
import { buildFolderTree } from '@/database/folders.ts'
import { useSession } from '@/database/session.ts'
import { roleLabels } from '@/lib/teams/roles.ts'

export interface WorkspaceNav {
  workspace: ComputedRef<WorkspaceSummary>
  workspaces: ComputedRef<WorkspaceSummary[]>
  folderTree: ComputedRef<FolderNode[]>
  selectWorkspace(id: string): Promise<void>
}

export function toWorkspaceSummary(workspace: Workspace): WorkspaceSummary {
  if (workspace.kind === 'team') {
    return {
      id: workspace.id,
      name: workspace.name,
      kind: 'team',
      detail: workspace.role ? `Team · ${roleLabels[workspace.role]}` : 'Team workspace',
      ...(workspace.role && { role: workspace.role }),
    }
  }
  return { id: workspace.id, name: workspace.name, kind: 'personal', detail: 'On this device' }
}

/** Sidebar data: the current workspace, the others to switch to, and the folder tree. */
export function useWorkspaceNav(): WorkspaceNav {
  const session = useSession()
  const contents = useWorkspaceContents()
  return {
    workspace: computed(() =>
      session.workspace.value
        ? toWorkspaceSummary(session.workspace.value)
        : { id: '', name: 'Workspace', kind: 'personal', detail: 'On this device' },
    ),
    workspaces: computed(() => session.workspaces.value.map(toWorkspaceSummary)),
    folderTree: computed(() => buildFolderTree(contents.folders.value)),
    selectWorkspace: (id) => session.selectWorkspace(id),
  }
}
