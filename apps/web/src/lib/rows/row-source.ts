import type { RecipientList, RecipientPhoto, RecipientsRepository } from '@certinova/storage'
import type { RecipientCells } from './row-values.ts'

export const ROW_PAGE_SIZE = 500

/** Recipient lists of a project and their rows, in list order. */
export interface RowSource {
  lists(projectId: string): Promise<RecipientList[]>
  /** One page of rows. */
  page(listId: string, offset: number, limit: number): Promise<RecipientCells[]>
  /** Every row, read page by page. Stops early when `signal` aborts. */
  all(listId: string, signal?: AbortSignal): Promise<RecipientCells[]>
  /** The list's photos, without bytes. */
  photos?(listId: string): Promise<RecipientPhoto[]>
}

export function createRowSource(
  recipients: Pick<RecipientsRepository, 'lists' | 'rows'> &
    Partial<Pick<RecipientsRepository, 'photos'>>,
  pageSize = ROW_PAGE_SIZE,
): RowSource {
  async function page(listId: string, offset: number, limit: number): Promise<RecipientCells[]> {
    const rows = await recipients.rows(listId, { offset, limit })
    return rows.map((row) => row.values)
  }
  return {
    async lists(projectId) {
      const lists = await recipients.lists(projectId)
      return lists.filter((list) => list.purgedAt === null)
    },
    page,
    ...(recipients.photos && { photos: recipients.photos.bind(recipients) }),
    async all(listId, signal) {
      const out: RecipientCells[] = []
      for (;;) {
        signal?.throwIfAborted()
        const rows = await page(listId, out.length, pageSize)
        out.push(...rows)
        if (rows.length < pageSize) return out
      }
    },
  }
}
