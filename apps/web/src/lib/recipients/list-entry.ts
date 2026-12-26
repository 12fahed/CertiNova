import type { RouteLocationRaw } from 'vue-router'
import type { RecipientList } from '@certinova/storage'

export function listPath(projectId: string, listId: string): string {
  return `/projects/${projectId}/recipients/${listId}`
}

/** The project page with the new-list dialog open. */
export function newListLocation(projectId: string): RouteLocationRaw {
  return { path: `/projects/${projectId}`, query: { new: 'list' } }
}

/**
 * Where `/projects/:id/recipients` goes: the list named by `?list=`, else the most recently
 * changed one, else the project page with the new-list dialog open.
 */
export function listEntryTarget(
  projectId: string,
  lists: readonly Pick<RecipientList, 'id' | 'updatedAt'>[],
  requested?: string | null,
): RouteLocationRaw {
  const named = requested ? lists.find((list) => list.id === requested) : undefined
  const latest = named ?? [...lists].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return latest ? listPath(projectId, latest.id) : newListLocation(projectId)
}
