import { shallowRef, toValue, watch, type MaybeRefOrGetter, type ShallowRef } from 'vue'
import type { DataSource, RecipientList } from '@certinova/storage'
import { checkRows, requirements } from '@/lib/recipients/checks.ts'
import { projectDesigns, projectFields } from '@/lib/recipients/list-model.ts'
import { suggestFieldMap } from '@/lib/recipients/match.ts'
import { createPhotoIndex } from '@/lib/recipients/photo-match.ts'

/** Lists up to this many rows get a problem count on the project page. */
export const PROBLEM_COUNT_MAX_ROWS = 5_000

/** Rows with a problem per list, against every design of the project. Large lists are skipped. */
export async function listProblemCounts(
  data: DataSource,
  projectId: string,
  lists: readonly Pick<RecipientList, 'id' | 'rowCount' | 'photoCount'>[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const small = lists.filter((list) => list.rowCount <= PROBLEM_COUNT_MAX_ROWS)
  if (small.length === 0) return out
  const designs = projectDesigns(await data.designs.list(projectId)).map((d) => d.document)
  const need = requirements(designs)
  const fields = projectFields(designs)
  for (const summary of small) {
    const list = await data.recipients.getList(summary.id)
    if (!list) continue
    const [rows, photos] = await Promise.all([
      data.recipients.rows(list.id),
      list.photoCount > 0 && need.photoFields.length > 0 ? data.recipients.photos(list.id) : [],
    ])
    const map =
      Object.keys(list.fieldMap).length > 0
        ? list.fieldMap
        : suggestFieldMap(list.columns, fields).map
    const result = checkRows(
      rows.map((row) => row.values),
      map,
      need.required,
      {
        nameField: need.nameField,
        photoFields: need.photoFields,
        hasPhoto: createPhotoIndex(photos).has,
      },
    )
    out.set(list.id, result.problems.size)
  }
  return out
}

/** Problem counts for the project page, refreshed when the lists change. */
export function useListProblems(
  data: DataSource,
  projectId: MaybeRefOrGetter<string>,
  lists: MaybeRefOrGetter<readonly Pick<RecipientList, 'id' | 'rowCount' | 'photoCount'>[]>,
): ShallowRef<ReadonlyMap<string, number>> {
  const counts = shallowRef<ReadonlyMap<string, number>>(new Map())
  let run = 0
  watch(
    () => [toValue(projectId), toValue(lists)] as const,
    async ([id, current]) => {
      const mine = ++run
      try {
        const next = await listProblemCounts(data, id, current)
        if (mine === run) counts.value = next
      } catch {
        if (mine === run) counts.value = new Map()
      }
    },
    { immediate: true },
  )
  return counts
}
