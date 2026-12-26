import type { DesignDocument } from '@certinova/render'
import type { Design } from '@certinova/storage'
import { toStored } from '@/lib/studio/design-store.ts'
import { useSession, type Session } from './session.ts'

export interface DesignActions {
  create(input: { projectId: string; name: string; document: DesignDocument }): Promise<Design>
  rename(id: string, name: string): Promise<Design>
  delete(id: string): Promise<void>
}

/** Design writes outside the studio. Every write refreshes the open queries. */
export function createDesignActions(session: Session): DesignActions {
  const { data } = session.db

  async function write<T>(work: () => Promise<T>, created = false): Promise<T> {
    const result = await work()
    session.invalidate()
    if (created) void session.requestPersistenceOnce().catch(() => undefined)
    return result
  }

  return {
    create: ({ projectId, name, document }) =>
      write(() => data.designs.create({ projectId, name, document: toStored(document) }), true),
    rename: (id, name) => write(() => data.designs.update(id, { name })),
    delete: (id) => write(() => data.designs.delete(id)),
  }
}

export function useDesignActions(): DesignActions {
  return createDesignActions(useSession())
}
