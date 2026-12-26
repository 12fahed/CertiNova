import type { BatchStatus } from '@certinova/storage'
import type { ThumbnailTone, Crumb } from '@/components/workspace/types.ts'
import type { ProjectProgress } from '@/lib/project-steps.ts'

/** View models for the project page. Storage records are mapped into these. */
export interface DesignSummary {
  id: string
  name: string
  /** Latest saved version number; `null` until the first save. */
  version: number | null
  /** "A4 landscape", or the size in mm. Null when the document is not a valid design. */
  pageSize: string | null
  updatedAt: Date
  /** The stored document, for the thumbnail. */
  document: unknown
  kind: string
  tone: ThumbnailTone
  /** Name of the team member holding the edit lock. Team workspaces only. */
  lockedBy?: string
}

export interface RecipientListSummary {
  id: string
  name: string
  rows: number
  /** Where the rows came from, e.g. "participants.xlsx" or "pasted". */
  source?: string
  photos: number
  updatedAt: Date
  /** Rows with a problem. Null until checked; large lists are not checked here. */
  problems: number | null
}

export interface BatchSummary {
  id: string
  listName: string
  designName: string
  designVersion: number | null
  status: BatchStatus
  count: number
  issuedAt: Date
  revoked: number
  /** Team workspaces only. */
  issuedBy?: string
}

export interface ProjectSummary {
  id: string
  name: string
  /** Folder path above the project. */
  crumbs: Crumb[]
  storedIn: 'device' | 'team'
  updatedAt: Date
  designs: DesignSummary[]
  lists: RecipientListSummary[]
  batches: BatchSummary[]
  progress: ProjectProgress
}
