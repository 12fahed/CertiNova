import type { RouteLocationRaw } from 'vue-router'
import type { Design } from '@certinova/storage'

export function studioPath(projectId: string, designId: string): string {
  return `/projects/${projectId}/designs/${designId}`
}

/** The project page with the new-design dialog open. */
export function newDesignLocation(projectId: string): RouteLocationRaw {
  return { path: `/projects/${projectId}`, query: { new: 'design' } }
}

/**
 * Where `/projects/:id/design` goes: the design named by `?d=`, else the most recently edited
 * one, else the project page with the new-design dialog open.
 */
export function designEntryTarget(
  projectId: string,
  designs: readonly Pick<Design, 'id' | 'updatedAt'>[],
  requested?: string | null,
): RouteLocationRaw {
  const named = requested ? designs.find((d) => d.id === requested) : undefined
  const latest = named ?? [...designs].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return latest ? studioPath(projectId, latest.id) : newDesignLocation(projectId)
}
