import type { Field } from '@certinova/render'
import type { RecipientFieldMap, RecipientList } from '@certinova/storage'
import { suggestFieldMap } from '@/lib/recipients/match.ts'
import { listSource, manualTable, toRecords, type ImportResult } from '@/lib/recipients/table.ts'
import { useSession, type Session } from './session.ts'

export interface RecipientActions {
  /** A list from an imported table, with suggested matches for the project's design fields. */
  createFromImport(input: {
    projectId: string
    name: string
    result: ImportResult
    fields: readonly Field[]
  }): Promise<RecipientList>
  /** An empty list for typing rows, one column per design field (P5.2). */
  createEmpty(input: {
    projectId: string
    name: string
    fields: readonly Field[]
  }): Promise<RecipientList>
  rename(id: string, name: string): Promise<RecipientList>
  delete(id: string): Promise<void>
}

export function createRecipientActions(session: Session): RecipientActions {
  const { recipients } = session.db.data

  async function write<T>(work: () => Promise<T>, created = false): Promise<T> {
    const result = await work()
    session.invalidate()
    if (created) void session.requestPersistenceOnce().catch(() => undefined)
    return result
  }

  return {
    createFromImport: ({ projectId, name, result, fields }) =>
      write(
        () =>
          recipients.createList({
            projectId,
            name,
            columns: [...result.table.columns],
            rows: toRecords(result.table),
            fieldMap: suggestFieldMap(result.table.columns, fields).map,
            source: listSource(result.meta),
          }),
        true,
      ),
    createEmpty({ projectId, name, fields }) {
      const labels = fields.length > 0 ? fields.map((field) => field.label) : ['Name']
      const { columns } = manualTable(labels)
      const fieldMap: RecipientFieldMap = {}
      columns.forEach((column, i) => (fieldMap[column] = fields[i]?.key ?? null))
      return write(
        () =>
          recipients.createList({
            projectId,
            name,
            columns: [...columns],
            fieldMap,
            source: { kind: 'manual' },
          }),
        true,
      )
    },
    rename: (id, name) => write(() => recipients.updateList(id, { name })),
    delete: (id) => write(() => recipients.deleteList(id)),
  }
}

export function useRecipientActions(): RecipientActions {
  return createRecipientActions(useSession())
}
