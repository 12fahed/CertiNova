import { invalid } from '../errors.ts'
import type { Page } from '../types.ts'
import { PAGE_SIZE } from './client.ts'
import { toStorageError } from './errors.ts'

type RangeQuery<T> = (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>

/**
 * Reads `page` (or everything) in requests of at most `PAGE_SIZE` rows, because PostgREST caps
 * each response at `max_rows`. `query` must have a stable order.
 */
export async function readPages<T>(
  query: RangeQuery<T>,
  page: Page = {},
  pageSize = PAGE_SIZE,
): Promise<T[]> {
  const offset = page.offset ?? 0
  const limit = page.limit ?? -1
  if (!Number.isInteger(limit) || !Number.isInteger(offset) || offset < 0) {
    throw invalid('Page offset and limit must be whole numbers')
  }
  const end = limit < 0 ? Infinity : offset + limit
  const out: T[] = []
  for (let from = offset; from < end; from += pageSize) {
    const to = Math.min(from + pageSize, end) - 1
    const { data, error } = await query(from, to)
    if (error) throw toStorageError(error)
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < to - from + 1) break
  }
  return out
}

/** Splits long ID lists so each request URL stays short. */
export function chunk<T>(items: readonly T[], size = 100): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
