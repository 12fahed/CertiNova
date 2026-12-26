import type { Design, DesignVersion, DesignVersionSummary } from '@certinova/storage'
import { toStored, type DesignStore } from '@/lib/studio/design-store.ts'

/** A design store in memory that behaves like storage: versions, restore snapshots, failures. */
export function memoryDesignStore(document: unknown) {
  const design: Design = {
    id: 'd1',
    projectId: 'p1',
    name: 'Participation',
    document: document as Design['document'],
    createdAt: 1,
    updatedAt: 1,
  }
  const versions: DesignVersion[] = []
  const summary = ({ document: _doc, ...rest }: DesignVersion): DesignVersionSummary => rest
  const snapshot = (reason: DesignVersion['reason'], label: string | null) => {
    const version: DesignVersion = {
      id: `v${versions.length + 1}`,
      designId: design.id,
      number: versions.length + 1,
      reason,
      label,
      createdAt: versions.length,
      pinned: false,
      document: structuredClone(design.document),
    }
    versions.unshift(version)
    return version
  }
  const store: DesignStore & { design: Design; writes: number; fail: boolean } = {
    design,
    writes: 0,
    fail: false,
    get: async (id) => (id === design.id ? structuredClone(design) : null),
    async saveDocument(_id, doc) {
      if (store.fail) throw new Error('write failed')
      store.writes++
      design.document = structuredClone(toStored(doc))
    },
    listVersions: async () => versions.map(summary),
    saveVersion: async (_id, label) => summary(snapshot('manual', label)),
    async restoreVersion(versionId) {
      const target = versions.find((v) => v.id === versionId)!
      snapshot('restore', null)
      design.document = structuredClone(target.document)
      return structuredClone(design.document)
    },
  }
  return store
}
