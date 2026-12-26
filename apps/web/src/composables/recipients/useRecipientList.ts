import { computed, ref, shallowRef, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { Field } from '@certinova/render'
import {
  StorageError,
  type DataSource,
  type RecipientFieldMap,
  type RecipientList,
  type RecipientPhoto,
  type RecipientValues,
} from '@certinova/storage'
import { errorMessage } from '@/lib/errors.ts'
import {
  checkRows,
  labelsFrom,
  requirements as requirementsOf,
  type CheckResult,
  type LabelOf,
  type Requirements,
} from '@/lib/recipients/checks.ts'
import {
  assignField,
  dropKey,
  freeColumnName,
  mapFor,
  mergeFieldMap,
  photoFieldKeys,
  projectDesigns,
  projectFields,
  renameInMap,
  renameKey,
  unionColumns,
  type ProjectDesign,
} from '@/lib/recipients/list-model.ts'
import { columnsByField, suggestFieldMap } from '@/lib/recipients/match.ts'
import { createPhotoIndex, type PhotoIndex } from '@/lib/recipients/photo-match.ts'
import { photoInput, type PreparedPhoto } from '@/lib/recipients/photos.ts'
import { listSource, toRecords, type ImportResult } from '@/lib/recipients/table.ts'

export interface ListRow {
  readonly id: string
  readonly values: RecipientValues
}

export type ImportMode = 'replace' | 'append'

/** `'all'` checks against every design; otherwise a design ID. */
export type CheckTarget = string

export interface RecipientListState {
  readonly status: Ref<'loading' | 'ready' | 'missing' | 'error'>
  readonly list: ShallowRef<RecipientList | null>
  readonly rows: ShallowRef<readonly ListRow[]>
  readonly designs: ShallowRef<readonly ProjectDesign[]>
  /** Fields of every design in the project. */
  readonly fields: ComputedRef<readonly Field[]>
  readonly fieldMap: ShallowRef<RecipientFieldMap>
  /** Columns matched as "likely" that the user has not looked at yet. */
  readonly likely: ShallowRef<ReadonlySet<string>>
  readonly photos: ShallowRef<readonly RecipientPhoto[]>
  readonly photoIndex: ComputedRef<PhotoIndex<RecipientPhoto>>
  /** Fields any design draws as a photo. */
  readonly photoFields: ComputedRef<readonly string[]>
  /** The column matched to a photo field, if any. */
  readonly photoColumn: ComputedRef<string | null>
  readonly checkTarget: Ref<CheckTarget>
  readonly requirements: ComputedRef<Requirements>
  readonly labelOf: ComputedRef<LabelOf>
  readonly checks: ShallowRef<CheckResult>
  /** The last failed write, for the status line. */
  readonly error: ShallowRef<string | null>
  /** Writes waiting or running. */
  readonly saving: ComputedRef<boolean>
  load(): Promise<void>
  setField(column: string, field: string | null): void
  /** Optimistic; rolls back and sets `error` when the write fails. */
  updateCell(index: number, column: string, value: string): Promise<boolean>
  /** Returns the new row's index. */
  addRow(): Promise<number | null>
  deleteRows(ids: readonly string[]): Promise<void>
  addColumn(name: string, field?: string | null): Promise<string | null>
  renameColumn(from: string, to: string): Promise<void>
  deleteColumn(name: string): Promise<void>
  importRows(result: ImportResult, mode: ImportMode): Promise<void>
  addPhotos(
    photos: readonly PreparedPhoto[],
    options?: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
  ): Promise<void>
  removePhotos(): Promise<void>
  /** Checks now instead of after the debounce. */
  checkNow(): void
  /** Saves the field map now and waits for every write. */
  flush(): Promise<void>
  dispose(): void
}

export interface RecipientListOptions {
  readonly data: DataSource
  readonly projectId: string
  readonly listId: string
  /** Called after every write, so other screens refresh. */
  readonly onWrite?: () => void
  readonly checkDelayMs?: number
  readonly mapDelayMs?: number
}

const PAGE = 5_000
const PHOTO_CHUNK = 20
const EMPTY: CheckResult = {
  problems: new Map(),
  summary: {
    rows: 0,
    blockedRows: 0,
    missing: {},
    missingPhoto: {},
    duplicates: 0,
    unmapped: [],
    canIssue: false,
  },
}

const toRow = (row: { id: string; values: RecipientValues }): ListRow => ({
  id: row.id,
  values: row.values,
})

/** The recipient list screen's data: rows, field map, photos and checks, saved as they change. */
export function createRecipientList(options: RecipientListOptions): RecipientListState {
  const { data, listId } = options
  const recipients = data.recipients
  const onWrite = options.onWrite ?? (() => {})
  const checkDelay = options.checkDelayMs ?? 200
  const mapDelay = options.mapDelayMs ?? 400

  const status = ref<RecipientListState['status']['value']>('loading')
  const list = shallowRef<RecipientList | null>(null)
  const rows = shallowRef<readonly ListRow[]>([])
  const designs = shallowRef<readonly ProjectDesign[]>([])
  const fieldMap = shallowRef<RecipientFieldMap>({})
  const likely = shallowRef<ReadonlySet<string>>(new Set())
  const photos = shallowRef<readonly RecipientPhoto[]>([])
  const checkTarget = ref<CheckTarget>('all')
  const checks = shallowRef<CheckResult>(EMPTY)
  const error = shallowRef<string | null>(null)
  const pendingWrites = ref(0)
  let queue: Promise<unknown> = Promise.resolve()
  let checkTimer: ReturnType<typeof setTimeout> | undefined
  let mapTimer: ReturnType<typeof setTimeout> | undefined
  let mapDirty = false
  let disposed = false

  const fields = computed(() => projectFields(designs.value.map((d) => d.document)))
  const photoFields = computed(() => photoFieldKeys(designs.value.map((d) => d.document)))
  const photoIndex = computed(() => createPhotoIndex(photos.value))
  const photoColumn = computed(() => {
    const byField = columnsByField(fieldMap.value)
    for (const field of photoFields.value) {
      const column = byField.get(field)
      if (column !== undefined) return column
    }
    return null
  })
  const requirements = computed(() => {
    const all = designs.value
    const chosen = all.find((design) => design.id === checkTarget.value)
    return requirementsOf(chosen ? chosen.document : all.map((design) => design.document))
  })
  const labelOf = computed(() => labelsFrom(fields.value))

  /** Runs writes one after another, so a rename never races a cell edit. */
  function enqueue<T>(work: () => Promise<T>): Promise<T> {
    pendingWrites.value++
    const run = queue.then(work)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run.finally(() => {
      pendingWrites.value--
      if (!disposed) onWrite()
    })
  }

  function fail(cause: unknown, what: string): void {
    error.value = `${what} ${errorMessage(cause)}`
  }

  function checkNow(): void {
    clearTimeout(checkTimer)
    const need = requirements.value
    checks.value = checkRows(
      rows.value.map((row) => row.values),
      fieldMap.value,
      need.required,
      {
        nameField: need.nameField,
        photoFields: need.photoFields,
        hasPhoto: photoIndex.value.has,
      },
    )
  }

  // Edits wait for a pause; added or deleted rows check at once, as problems are by row index.
  const stopChecks = watch([rows, fieldMap, requirements, photoIndex], ([next], [previous]) => {
    if (status.value !== 'ready') return
    clearTimeout(checkTimer)
    if (next.length !== previous.length) checkNow()
    else checkTimer = setTimeout(checkNow, checkDelay)
  })

  async function readRows(): Promise<ListRow[]> {
    const out: ListRow[] = []
    for (;;) {
      const page = await recipients.rows(listId, { offset: out.length, limit: PAGE })
      for (const row of page) out.push(toRow(row))
      if (page.length < PAGE) return out
    }
  }

  async function reloadRows(): Promise<void> {
    rows.value = await readRows()
  }

  async function load(): Promise<void> {
    status.value = 'loading'
    try {
      const found = await recipients.getList(listId)
      if (!found || found.projectId !== options.projectId) {
        status.value = 'missing'
        return
      }
      const [loadedRows, loadedPhotos, stored] = await Promise.all([
        readRows(),
        recipients.photos(listId),
        data.designs.list(options.projectId),
      ])
      if (disposed) return
      list.value = found
      rows.value = loadedRows
      photos.value = loadedPhotos
      designs.value = projectDesigns(stored)
      fieldMap.value = mapFor(found.fieldMap, found.columns)
      // "Likely" suggestions that are still in the map get a second look.
      const suggestion = suggestFieldMap(found.columns, fields.value)
      likely.value = new Set(
        found.columns.filter(
          (column) =>
            suggestion.confidence[column] === 'likely' &&
            suggestion.map[column] === fieldMap.value[column],
        ),
      )
      status.value = 'ready'
      checkNow()
    } catch (cause) {
      error.value = errorMessage(cause)
      status.value = 'error'
    }
  }

  function saveMap(): Promise<void> {
    clearTimeout(mapTimer)
    if (!mapDirty) return Promise.resolve()
    mapDirty = false
    const map = fieldMap.value
    return enqueue(async () => {
      list.value = await recipients.updateList(listId, { fieldMap: map })
    }).catch((cause) => fail(cause, 'The column matches were not saved.'))
  }

  function setField(column: string, field: string | null): void {
    fieldMap.value = assignField(fieldMap.value, column, field)
    if (likely.value.has(column)) {
      const next = new Set(likely.value)
      next.delete(column)
      likely.value = next
    }
    mapDirty = true
    clearTimeout(mapTimer)
    mapTimer = setTimeout(() => void saveMap(), mapDelay)
  }

  function replaceRow(index: number, row: ListRow): void {
    const next = rows.value.slice()
    next[index] = row
    rows.value = next
  }

  async function updateCell(index: number, column: string, value: string): Promise<boolean> {
    const before = rows.value[index]
    if (!before || (before.values[column] ?? '') === value) return true
    const after: ListRow = { id: before.id, values: { ...before.values, [column]: value } }
    replaceRow(index, after)
    error.value = null
    try {
      await enqueue(() => recipients.updateRow(after.id, after.values))
      return true
    } catch (cause) {
      const at = rows.value.indexOf(after)
      if (at >= 0) replaceRow(at, before)
      fail(cause, 'The change was not saved.')
      return false
    }
  }

  async function addRow(): Promise<number | null> {
    try {
      const row = await enqueue(async () => {
        const updated = await recipients.appendRows(listId, [{}])
        list.value = updated
        const [added] = await recipients.rows(listId, { offset: updated.rowCount - 1, limit: 1 })
        return added
      })
      if (!row) return null
      rows.value = [...rows.value, toRow(row)]
      return rows.value.length - 1
    } catch (cause) {
      fail(cause, 'The row was not added.')
      return null
    }
  }

  async function deleteRows(ids: readonly string[]): Promise<void> {
    const gone = new Set(ids)
    const before = rows.value
    rows.value = before.filter((row) => !gone.has(row.id))
    try {
      await enqueue(() => recipients.deleteRows([...ids]))
    } catch (cause) {
      rows.value = before
      fail(cause, 'The rows were not deleted.')
    }
  }

  function columns(): string[] {
    return [...(list.value?.columns ?? [])]
  }

  async function saveColumns(next: string[], map: RecipientFieldMap): Promise<void> {
    mapDirty = false
    clearTimeout(mapTimer)
    fieldMap.value = map
    list.value = await recipients.updateList(listId, { columns: next, fieldMap: map })
  }

  async function addColumn(name: string, field: string | null = null): Promise<string | null> {
    const current = columns()
    const column = freeColumnName(current, name)
    const map = assignField({ ...fieldMap.value, [column]: null }, column, field)
    try {
      await enqueue(() => saveColumns([...current, column], mapFor(map, [...current, column])))
      return column
    } catch (cause) {
      fail(cause, 'The column was not added.')
      return null
    }
  }

  /** Rewrites every row, then reads them back with their new IDs. */
  async function rewriteRows(transform: (values: RecipientValues) => RecipientValues) {
    const next = rows.value.map((row) => transform(row.values))
    await recipients.replaceRows(listId, next)
    await reloadRows()
  }

  async function renameColumn(from: string, to: string): Promise<void> {
    const name = to.trim()
    const current = columns()
    if (name === from || !current.includes(from)) return
    const others = current.filter((column) => column !== from)
    if (freeColumnName(others, name) !== name) {
      throw new StorageError('invalid', `There is already a column named “${name}”.`)
    }
    await enqueue(async () => {
      const next = current.map((column) => (column === from ? name : column))
      await saveColumns(next, renameInMap(fieldMap.value, from, name))
      await rewriteRows((values) => renameKey(values, from, name))
    }).catch((cause) => {
      fail(cause, 'The column was not renamed.')
      return load()
    })
  }

  async function deleteColumn(name: string): Promise<void> {
    const current = columns()
    if (!current.includes(name)) return
    await enqueue(async () => {
      const next = current.filter((column) => column !== name)
      await saveColumns(next, mapFor(fieldMap.value, next))
      await rewriteRows((values) => dropKey(values, name))
    }).catch((cause) => {
      fail(cause, 'The column was not deleted.')
      return load()
    })
  }

  async function importRows(result: ImportResult, mode: ImportMode): Promise<void> {
    const incoming = [...result.table.columns]
    const next = mode === 'replace' ? incoming : unionColumns(columns(), incoming)
    const merged = mergeFieldMap(fieldMap.value, next, fields.value)
    await enqueue(async () => {
      mapDirty = false
      clearTimeout(mapTimer)
      // Appended rows keep the list's original source, unless it started empty.
      const kept = mode === 'append' && list.value?.source && list.value.source.kind !== 'manual'
      await recipients.updateList(listId, {
        columns: next,
        fieldMap: merged.map,
        ...(kept ? {} : { source: listSource(result.meta) }),
      })
      const records = toRecords(result.table)
      list.value =
        mode === 'replace'
          ? await recipients.replaceRows(listId, records)
          : await recipients.appendRows(listId, records)
      fieldMap.value = merged.map
      likely.value = new Set(next.filter((column) => merged.confidence[column] === 'likely'))
      await reloadRows()
    })
  }

  async function refreshPhotos(): Promise<void> {
    photos.value = await recipients.photos(listId)
    list.value = await recipients.getList(listId)
  }

  async function addPhotos(
    prepared: readonly PreparedPhoto[],
    progress: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
  ): Promise<void> {
    try {
      for (let i = 0; i < prepared.length; i += PHOTO_CHUNK) {
        progress.signal?.throwIfAborted()
        const chunk = prepared.slice(i, i + PHOTO_CHUNK).map(photoInput)
        await enqueue(() => recipients.putPhotos(listId, chunk))
        progress.onProgress?.(Math.min(i + PHOTO_CHUNK, prepared.length), prepared.length)
      }
    } finally {
      await refreshPhotos()
    }
  }

  async function removePhotos(): Promise<void> {
    const ids = photos.value.map((photo) => photo.id)
    if (ids.length === 0) return
    await enqueue(() => recipients.deletePhotos(ids))
    await refreshPhotos()
  }

  async function flush(): Promise<void> {
    await saveMap()
    await queue
  }

  return {
    status,
    list,
    rows,
    designs,
    fields,
    fieldMap,
    likely,
    photos,
    photoIndex,
    photoFields,
    photoColumn,
    checkTarget,
    requirements,
    labelOf,
    checks,
    error,
    saving: computed(() => pendingWrites.value > 0),
    load,
    setField,
    updateCell,
    addRow,
    deleteRows,
    addColumn,
    renameColumn,
    deleteColumn,
    importRows,
    addPhotos,
    removePhotos,
    checkNow,
    flush,
    dispose() {
      void flush()
      disposed = true
      clearTimeout(checkTimer)
      stopChecks()
    },
  }
}
