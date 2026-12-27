import { toValue, type MaybeRefOrGetter } from 'vue'
import type {
  Batch,
  DataSource,
  Design,
  DesignVersionSummary,
  RecipientList,
  RoutedDataSource,
} from '@certinova/storage'
import { toneFor } from '@/components/common/tone-for.ts'
import type { BatchSummary, DesignSummary, ProjectSummary } from '@/components/project/types.ts'
import { folderPath } from '@/database/folders.ts'
import { useQuery } from '@/database/query.ts'
import { useSession } from '@/database/session.ts'
import { describePageSize } from '@/lib/design/paper.ts'
import { revocable, revokedInBatch } from '@/lib/signing/batch-revocations.ts'
import type { RevocationReader } from '@/lib/signing/revocations.ts'
import { useSigningServices } from './signing/useSigningServices.ts'

function pageSizeOf(document: unknown): string | null {
  const page = (document as { page?: { width?: unknown; height?: unknown } } | null)?.page
  if (typeof page?.width !== 'number' || typeof page.height !== 'number') return null
  return describePageSize({ width: page.width, height: page.height })
}

function toDesign(design: Design, versions: DesignVersionSummary[]): DesignSummary {
  return {
    id: design.id,
    name: design.name,
    version: versions[0]?.number ?? null,
    pageSize: pageSizeOf(design.document),
    updatedAt: new Date(design.updatedAt),
    document: design.document,
    kind: 'Certificate',
    tone: toneFor(design.id),
  }
}

function sourceName(list: RecipientList): string | undefined {
  switch (list.source?.kind) {
    case 'csv':
    case 'xlsx':
      return list.source.name
    case 'sheet':
      return 'Google Sheets'
    case 'paste':
      return 'pasted'
    default:
      return undefined
  }
}

const withSource = (source: string | undefined) => (source === undefined ? {} : { source })

/**
 * Loads one project with its designs, lists and batches. `null` means it does not exist.
 * With a revocation reader, team verifiable batches get their revoked count.
 */
export async function loadProjectSummary(
  data: DataSource,
  projectId: string,
  revocations: RevocationReader | null = null,
): Promise<ProjectSummary | null> {
  const project = await data.projects.get(projectId)
  if (!project) return null
  const [designs, lists, batches, folders] = await Promise.all([
    data.designs.list(project.id),
    data.recipients.lists(project.id),
    data.batches.list(project.id),
    data.folders.list(project.workspaceId),
  ])
  const versions = await Promise.all(designs.map((d) => data.designVersions.list(d.id)))

  const designNames = new Map(designs.map((d) => [d.id, d.name]))
  const listNames = new Map(lists.map((l) => [l.id, l.name]))
  const versionNumbers = new Map(versions.flat().map((v) => [v.id, v.number]))
  const shown = batches.filter((b) => b.kind !== 'sample')
  const revoked = new Map<string, number>()
  if (revocations) {
    await Promise.all(
      shown.filter(revocable).map(async (batch) => {
        const count = await revokedInBatch(revocations, data.batches, batch).catch(() => 0)
        revoked.set(batch.id, count)
      }),
    )
  }

  const toBatch = (batch: Batch): BatchSummary => ({
    id: batch.id,
    listName: (batch.recipientListId && listNames.get(batch.recipientListId)) || 'Recipients',
    designName: (batch.designId && designNames.get(batch.designId)) || 'Deleted design',
    designVersion: (batch.designVersionId && versionNumbers.get(batch.designVersionId)) || null,
    status: batch.status,
    count: batch.rowCount,
    issuedAt: new Date(batch.createdAt),
    revoked: revoked.get(batch.id) ?? 0,
  })

  const path = project.folderId ? folderPath(folders, project.folderId) : []
  return {
    id: project.id,
    name: project.name,
    crumbs: [
      { name: 'Projects', to: '/' },
      ...path.map((folder) => ({ name: folder.name, to: `/folders/${folder.id}` })),
    ],
    storedIn:
      'kindOf' in data && (data as RoutedDataSource).kindOf(project.workspaceId) === 'team'
        ? 'team'
        : 'device',
    updatedAt: new Date(project.updatedAt),
    designs: designs.map((d, i) => toDesign(d, versions[i] ?? [])),
    lists: lists.map((l) => ({
      id: l.id,
      name: l.name,
      rows: l.rowCount,
      ...withSource(sourceName(l)),
      photos: l.photoCount,
      updatedAt: new Date(l.updatedAt),
      problems: null,
    })),
    batches: shown.map(toBatch),
    progress: {
      designsReady: designs.length,
      recipientLists: lists.filter((l) => l.rowCount > 0).length,
      recipientProblems: 0,
      batchesIssued: shown.filter((b) => b.status === 'issued').length,
    },
  }
}

/** One project's summary, refreshed after writes. `project` is `null` when it does not exist. */
export function useProjectSummary(projectId: MaybeRefOrGetter<string>) {
  const session = useSession()
  const revocations = useSigningServices().revocations
  const query = useQuery(
    () => toValue(projectId) || null,
    (id) => loadProjectSummary(session.db.data, id, revocations),
    null as ProjectSummary | null,
  )
  return { project: query.data, loading: query.loading, error: query.error }
}
