import type { Folder, Project } from '@certinova/storage'
import { useSession, type Session } from './session.ts'

export interface WorkspaceActions {
  createProject(input: { name: string; folderId: string | null }): Promise<Project>
  createFolder(input: { name: string; parentId: string | null }): Promise<Folder>
  renameProject(id: string, name: string): Promise<Project>
  renameFolder(id: string, name: string): Promise<Folder>
  deleteProject(id: string): Promise<void>
  deleteFolder(id: string): Promise<void>
}

/** Writes in the current workspace. Every write refreshes the open queries. */
export function createWorkspaceActions(session: Session): WorkspaceActions {
  const { data } = session.db

  const workspaceId = (): string => {
    const id = session.workspaceId.value
    if (!id) throw new Error('No workspace is open')
    return id
  }

  async function write<T>(work: () => Promise<T>, created = false): Promise<T> {
    const result = await work()
    session.invalidate()
    // The first thing a person makes is the moment to ask the browser to keep it.
    if (created) void session.requestPersistenceOnce().catch(() => undefined)
    return result
  }

  return {
    createProject: ({ name, folderId }) =>
      write(() => data.projects.create({ workspaceId: workspaceId(), name, folderId }), true),
    createFolder: ({ name, parentId }) =>
      write(() => data.folders.create({ workspaceId: workspaceId(), name, parentId }), true),
    renameProject: (id, name) => write(() => data.projects.update(id, { name })),
    renameFolder: (id, name) => write(() => data.folders.update(id, { name })),
    deleteProject: (id) => write(() => data.projects.delete(id)),
    deleteFolder: (id) => write(() => data.folders.delete(id)),
  }
}

export function useWorkspaceActions(): WorkspaceActions {
  return createWorkspaceActions(useSession())
}
