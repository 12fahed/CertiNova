import type { DesignDocument } from '@certinova/render'
import type {
  DataSource,
  Design,
  DesignDocument as StoredDocument,
  DesignVersionSummary,
} from '@certinova/storage'

/** What the studio needs from storage, so the session can be tested without a database. */
export interface DesignStore {
  get(designId: string): Promise<Design | null>
  saveDocument(designId: string, document: DesignDocument): Promise<void>
  listVersions(designId: string): Promise<DesignVersionSummary[]>
  saveVersion(designId: string, label: string | null): Promise<DesignVersionSummary>
  /** Storage snapshots the current document first, then replaces it. Returns the raw document. */
  restoreVersion(versionId: string): Promise<unknown>
}

/** The design format is plain JSON; storage types it loosely until it knows the format. */
export function toStored(document: DesignDocument): StoredDocument {
  return document as unknown as StoredDocument
}

export function createDesignStore(data: DataSource, onWrite: () => void = () => {}): DesignStore {
  return {
    get: (id) => data.designs.get(id),
    async saveDocument(id, document) {
      await data.designs.update(id, { document: toStored(document) })
    },
    listVersions: (id) => data.designVersions.list(id),
    async saveVersion(id, label) {
      const version = await data.designVersions.save(id, { label })
      onWrite()
      return version
    },
    async restoreVersion(versionId) {
      const design = await data.designVersions.restore(versionId)
      onWrite()
      return design.document
    },
  }
}
