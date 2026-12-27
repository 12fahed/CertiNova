import type { Batch, DataSource } from '@certinova/storage'
import { useQuery } from '@/database/query.ts'

/** A batch with the names the list shows. */
export interface IssuedBatch {
  readonly batch: Batch
  readonly listName: string
  /** "Participation · v4", or a note that the design is gone. */
  readonly designLabel: string
}

export async function loadIssuedBatches(
  data: DataSource,
  projectId: string,
): Promise<IssuedBatch[]> {
  const [batches, designs, lists] = await Promise.all([
    data.batches.list(projectId),
    data.designs.list(projectId),
    data.recipients.lists(projectId),
  ])
  const versions = (await Promise.all(designs.map((d) => data.designVersions.list(d.id)))).flat()
  const designNames = new Map(designs.map((d) => [d.id, d.name]))
  const listNames = new Map(lists.map((l) => [l.id, l.name]))
  const versionNumbers = new Map(versions.map((v) => [v.id, v.number]))
  return batches
    .filter((batch) => batch.kind !== 'sample')
    .map((batch) => {
      const design = batch.designId ? designNames.get(batch.designId) : undefined
      const version = batch.designVersionId ? versionNumbers.get(batch.designVersionId) : undefined
      return {
        batch,
        listName: (batch.recipientListId && listNames.get(batch.recipientListId)) || 'Recipients',
        designLabel: design ? (version ? `${design} · v${version}` : design) : 'Deleted design',
      }
    })
}

/** The project's batches, newest first, refreshed after every write. */
export function useIssuedBatches(data: DataSource, projectId: () => string) {
  return useQuery(projectId, (id) => loadIssuedBatches(data, id), [] as IssuedBatch[])
}
