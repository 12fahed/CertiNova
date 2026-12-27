import type { TeamRole } from '@certinova/storage'

/** View models for the workspace home. Storage records are mapped into these. */
export type ThumbnailTone = 'clay' | 'oat' | 'sage' | 'lavender' | 'paper' | 'rose'

export interface WorkspaceSummary {
  id: string
  name: string
  kind: 'personal' | 'team'
  /** Short line under the name, e.g. "On this device" or "4 people". */
  detail: string
  /** The signed-in user's role, for teams. */
  role?: TeamRole
}

export interface FolderNode {
  id: string
  name: string
  children: FolderNode[]
}

export interface FolderSummary {
  id: string
  name: string
  folderCount: number
  projectCount: number
}

export interface ProjectCardData {
  id: string
  name: string
  /** Certificate kind shown on the thumbnail, e.g. "Certificate of completion". */
  kind: string
  /** Unknown until the storage layer returns counts with the project list. */
  designCount?: number
  batchCount?: number
  updatedAt: Date
  tone: ThumbnailTone
  thumbnailUrl?: string
}

export interface Crumb {
  name: string
  /** Route path; the last crumb usually has none. */
  to?: string
}
