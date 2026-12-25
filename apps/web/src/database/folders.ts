import type { Folder, Project } from '@certinova/storage'
import type { FolderNode } from '@/components/workspace/types.ts'

/** Builds the folder tree, children sorted by name. */
export function buildFolderTree(folders: readonly Folder[]): FolderNode[] {
  const byParent = new Map<string | null, Folder[]>()
  for (const folder of folders) {
    const siblings = byParent.get(folder.parentId) ?? []
    siblings.push(folder)
    byParent.set(folder.parentId, siblings)
  }
  const build = (parentId: string | null): FolderNode[] =>
    (byParent.get(parentId) ?? [])
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((folder) => ({ id: folder.id, name: folder.name, children: build(folder.id) }))
  return build(null)
}

/** The folder and every folder below it. */
export function subtreeIds(folders: readonly Folder[], rootId: string): Set<string> {
  const ids = new Set([rootId])
  let grew = true
  while (grew) {
    grew = false
    for (const folder of folders) {
      if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id)
        grew = true
      }
    }
  }
  return ids
}

/** Folders from the top down to `id`. Empty when it does not exist. */
export function folderPath(folders: readonly Folder[], id: string): Folder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const path: Folder[] = []
  let current = byId.get(id)
  while (current && path.length <= folders.length) {
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path
}

/** What deleting a folder removes: its subfolders and every project inside. */
export function folderContents(
  folders: readonly Folder[],
  projects: readonly Project[],
  id: string,
): { folders: number; projects: number } {
  const ids = subtreeIds(folders, id)
  return {
    folders: ids.size - 1,
    projects: projects.filter((p) => p.folderId !== null && ids.has(p.folderId)).length,
  }
}
