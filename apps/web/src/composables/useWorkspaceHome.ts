import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import type { Project } from '@certinova/storage'
import { toneFor } from '@/components/common/tone-for.ts'
import type { Crumb, FolderSummary, ProjectCardData } from '@/components/workspace/types.ts'
import { useWorkspaceContents } from '@/database/contents.ts'
import { folderContents, folderPath, subtreeIds } from '@/database/folders.ts'
import { useSession } from '@/database/session.ts'

export function toProjectCard(project: Project): ProjectCardData {
  return {
    id: project.id,
    name: project.name,
    kind: 'Certificate',
    updatedAt: new Date(project.updatedAt),
    tone: toneFor(project.id),
  }
}

/** Workspace home for the top level or one folder: subfolders, projects and search. */
export function useWorkspaceHome(folderId: MaybeRefOrGetter<string | null>) {
  const session = useSession()
  const contents = useWorkspaceContents()
  const search = ref('')

  const path = computed(() => {
    const id = toValue(folderId)
    return id ? folderPath(contents.folders.value, id) : []
  })
  const folder = computed(() => path.value.at(-1) ?? null)
  const loading = computed(() => !contents.loaded.value)
  const notFound = computed(
    () => contents.loaded.value && toValue(folderId) !== null && folder.value === null,
  )

  const crumbs = computed<Crumb[]>(() => {
    if (path.value.length === 0) return []
    return [
      { name: 'Projects', to: '/' },
      ...path.value.map((node, index) =>
        index === path.value.length - 1
          ? { name: node.name }
          : { name: node.name, to: `/folders/${node.id}` },
      ),
    ]
  })

  const folders = computed<FolderSummary[]>(() => {
    const parentId = folder.value?.id ?? null
    return contents.folders.value
      .filter((f) => f.parentId === parentId)
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map((f) => {
        const inside = folderContents(contents.folders.value, contents.projects.value, f.id)
        return {
          id: f.id,
          name: f.name,
          folderCount: inside.folders,
          projectCount: inside.projects,
        }
      })
  })

  // Top level shows every project (recent first); a folder shows what is inside it.
  const projects = computed<ProjectCardData[]>(() => {
    const scope = folder.value ? subtreeIds(contents.folders.value, folder.value.id) : null
    const query = search.value.trim().toLocaleLowerCase()
    return contents.projects.value
      .filter((p) => !scope || (p.folderId !== null && scope.has(p.folderId)))
      .filter((p) => !query || p.name.toLocaleLowerCase().includes(query))
      .toSorted((a, b) => b.updatedAt - a.updatedAt)
      .map(toProjectCard)
  })

  const isEmpty = computed(() => folders.value.length === 0 && projects.value.length === 0)

  return {
    workspace: computed(() => session.workspace.value),
    folder,
    crumbs,
    folders,
    projects,
    search,
    loading,
    isEmpty,
    notFound,
    error: contents.error,
  }
}
