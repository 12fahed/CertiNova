import {
  computed,
  inject,
  provide,
  shallowRef,
  watch,
  watchEffect,
  type ComputedRef,
  type InjectionKey,
  type ShallowRef,
} from 'vue'
import type { Field } from '@certinova/render'
import type { RecipientList } from '@certinova/storage'
import { SAMPLE_SYSTEM } from '@/lib/render/render-service.ts'
import { listFieldMapper } from '@/lib/recipients/match.ts'
import { createPhotoResolver, type PhotoResolver } from '@/lib/recipients/photo-source.ts'
import type { FieldMapper, FieldMapping } from '@/lib/rows/field-mapper.ts'
import {
  rowCaption,
  SAMPLE_POSITION,
  searchRows,
  sessionPositions,
  stepRow,
  type PositionMemory,
  type PreviewPosition,
} from '@/lib/rows/navigation.ts'
import type { RowSource } from '@/lib/rows/row-source.ts'
import { nameColumn, rowLabel, rowValues, type RecipientCells } from '@/lib/rows/row-values.ts'
import type { ScanClient } from '@/lib/scan/client.ts'
import { buildScanInput } from '@/lib/scan/input.ts'
import { issueTotal, mergeNotices, scanNotices, unmatchedNotices } from '@/lib/scan/notices.ts'
import type { ElementIssue, RowHit } from '@/lib/scan/protocol.ts'
import type { ScanState } from '@/lib/scan/status.ts'
import type { StudioContext } from './useStudio.ts'

/** Rescans this long after the last edit. */
export const SCAN_DEBOUNCE_MS = 600

interface LoadedRows {
  readonly list: RecipientList
  readonly cells: readonly RecipientCells[]
  /** Null when the source has no photos. */
  readonly photos: PhotoResolver | null
}

/** P4.6: the header's row navigator, the canvas row and the all-rows scan (P4.4). */
export interface RowPreview {
  readonly lists: ShallowRef<readonly RecipientList[]>
  readonly position: ShallowRef<PreviewPosition>
  readonly list: ComputedRef<RecipientList | null>
  readonly loading: ComputedRef<boolean>
  readonly count: ComputedRef<number>
  /** Labels (names) of the loaded rows, in list order. */
  readonly labels: ComputedRef<readonly string[]>
  /** "Sample values" or "Row 14 of 312 · Venkataraghavan S." */
  readonly caption: ComputedRef<string>
  readonly unmatched: ComputedRef<readonly Field[]>
  readonly scan: ShallowRef<ScanState>
  readonly issueCount: ComputedRef<number>
  /** Issues the "Show rows" sheet lists; null when it is closed. */
  readonly sheet: ShallowRef<readonly ElementIssue[] | null>
  readonly error: ShallowRef<string | null>
  refreshLists(): Promise<void>
  useSample(): void
  selectList(listId: string, index?: number): Promise<void>
  go(index: number): void
  step(delta: number): void
  search(query: string): { index: number; label: string }[]
  showRows(issues: readonly ElementIssue[]): void
  openHit(issue: ElementIssue, hit: RowHit): void
  dispose(): void
}

export interface RowPreviewOptions {
  readonly designId: string
  readonly source: RowSource
  readonly scanner: ScanClient
  /** Default: the list's stored field map, or suggestions for lists without one. */
  readonly mapper?: FieldMapper
  readonly memory?: PositionMemory
  readonly debounceMs?: number
}

export function createRowPreview(studio: StudioContext, options: RowPreviewOptions): RowPreview {
  const { source, scanner } = options
  const memory = options.memory ?? sessionPositions
  const debounceMs = options.debounceMs ?? SCAN_DEBOUNCE_MS
  const document = studio.session.document

  const lists = shallowRef<readonly RecipientList[]>([])
  const position = shallowRef<PreviewPosition>(SAMPLE_POSITION)
  const loaded = shallowRef<LoadedRows | null>(null)
  const scan = shallowRef<ScanState>({ status: 'off' })
  const sheet = shallowRef<readonly ElementIssue[] | null>(null)
  const error = shallowRef<string | null>(null)
  let loadAbort: AbortController | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let scanSeq = 0
  let disposed = false

  const listId = computed(() => (position.value.kind === 'row' ? position.value.listId : null))
  const list = computed(() => lists.value.find((l) => l.id === listId.value) ?? null)
  const rows = computed(() =>
    loaded.value && loaded.value.list.id === listId.value ? loaded.value : null,
  )
  const count = computed(() => rows.value?.cells.length ?? 0)
  const mapping = computed<FieldMapping | null>(() => {
    const doc = document.value
    const current = rows.value
    if (!doc || !current) return null
    const mapper = options.mapper ?? listFieldMapper(current.list.fieldMap)
    return mapper.map(doc.fields, current.list.columns)
  })
  const labels = computed(() => {
    const doc = document.value
    const current = rows.value
    if (!doc || !current || !mapping.value) return []
    const column = nameColumn(doc, mapping.value)
    return current.cells.map((cells) => rowLabel(cells, column))
  })
  const index = computed(() => (position.value.kind === 'row' ? position.value.index : 0))
  const caption = computed(() => {
    if (position.value.kind === 'sample') return 'Sample values'
    if (!rows.value) return 'Loading rows…'
    if (count.value === 0) return `${list.value?.name ?? 'List'} · no rows`
    return rowCaption(index.value, count.value, labels.value[index.value] ?? '')
  })
  const scanResult = computed(() => {
    const state = scan.value
    return state.status === 'done' || state.status === 'running' ? (state.result ?? null) : null
  })

  function setPosition(next: PreviewPosition): void {
    position.value = next
    memory.set(options.designId, next)
  }

  async function refreshLists(): Promise<void> {
    try {
      lists.value = await source.lists(studio.projectId)
      error.value = null
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      return
    }
    const current = position.value
    if (current.kind !== 'row') return
    const fresh = lists.value.find((l) => l.id === current.listId)
    if (!fresh) useSample()
    else if (
      loaded.value?.list.id === fresh.id &&
      loaded.value.list.updatedAt !== fresh.updatedAt
    ) {
      await selectList(fresh.id, current.index)
    }
  }

  function useSample(): void {
    loadAbort?.abort()
    loaded.value = null
    setPosition(SAMPLE_POSITION)
  }

  async function selectList(id: string, at = 0): Promise<void> {
    const target = lists.value.find((l) => l.id === id)
    if (!target) return
    loadAbort?.abort()
    const abort = new AbortController()
    loadAbort = abort
    setPosition({ kind: 'row', listId: id, index: Math.max(0, at) })
    if (loaded.value?.list.id !== id) loaded.value = null
    try {
      const [cells, photos] = await Promise.all([
        source.all(id, abort.signal),
        target.photoCount > 0 && source.photos ? source.photos(id) : null,
      ])
      if (abort.signal.aborted || disposed) return
      loaded.value = { list: target, cells, photos: photos && createPhotoResolver(photos) }
      go(at)
    } catch (cause) {
      if (abort.signal.aborted) return
      error.value = cause instanceof Error ? cause.message : String(cause)
      useSample()
    }
  }

  function go(at: number): void {
    const current = position.value
    if (current.kind !== 'row') return
    setPosition({ ...current, index: stepRow(at, count.value, 0) })
  }

  // The canvas shows the chosen row: mapped columns, samples for unmatched fields.
  watchEffect(() => {
    const doc = document.value
    const current = rows.value
    const cells = current?.cells[index.value]
    studio.previewRow.value =
      doc && mapping.value && cells ? rowValues(doc, mapping.value, cells) : null
    studio.previewPhotos.value = current?.photos ?? null
  })

  // Scans when a list is loaded, and again a moment after each edit.
  function schedule(delay: number): void {
    clearTimeout(timer)
    if (!rows.value) {
      scanSeq++
      scanner.cancel()
      scan.value = { status: 'off' }
      return
    }
    timer = setTimeout(() => void runScan(), delay)
  }

  async function runScan(): Promise<void> {
    const doc = document.value
    const current = rows.value
    const map = mapping.value
    if (!doc || !current || !map) return
    const seq = ++scanSeq
    const previous = scanResult.value
    const total = current.cells.length
    scan.value = { status: 'running', done: 0, total, result: previous }
    try {
      const input = await buildScanInput({
        design: doc,
        mapping: map,
        rows: current.cells,
        labels: labels.value,
        system: SAMPLE_SYSTEM,
        ...(current.photos && { photo: current.photos }),
        readFont: async (sha256) => (await studio.render.assets.read(sha256))?.bytes,
      })
      if (seq !== scanSeq) return
      const outcome = await scanner.scan(input, (done, of) => {
        if (seq === scanSeq) scan.value = { status: 'running', done, total: of, result: previous }
      })
      if (seq !== scanSeq || outcome.status === 'cancelled') return
      scan.value =
        outcome.status === 'done'
          ? { status: 'done', result: outcome.result, ms: outcome.ms }
          : { status: 'failed', message: outcome.message }
    } catch (cause) {
      if (seq === scanSeq) {
        scan.value = { status: 'failed', message: cause instanceof Error ? cause.message : '' }
      }
    }
  }

  const stopRows = watch(rows, () => schedule(0))
  const stopDoc = watch(document, () => {
    if (rows.value) schedule(debounceMs)
  })

  const showRows = (issues: readonly ElementIssue[]): void => {
    sheet.value = issues
  }

  // Unmatched fields and scan findings go under the elements' own warnings.
  watchEffect(() => {
    const doc = document.value
    const result = scanResult.value
    if (!doc || !rows.value) {
      studio.extraNotices.value = new Map()
      return
    }
    studio.extraNotices.value = mergeNotices(
      unmatchedNotices(doc, mapping.value?.unmatched ?? []),
      result
        ? scanNotices(result, doc, {
            fontName: studio.fontName,
            showRows: (issue) => showRows([issue]),
          })
        : new Map(),
    )
  })

  const remembered = memory.get(options.designId)
  void refreshLists().then(async () => {
    if (remembered.kind === 'row' && !disposed) {
      await selectList(remembered.listId, remembered.index)
    }
  })

  return {
    lists,
    position,
    list,
    loading: computed(() => position.value.kind === 'row' && !rows.value),
    count,
    labels,
    caption,
    unmatched: computed(() => (rows.value ? (mapping.value?.unmatched ?? []) : [])),
    scan,
    issueCount: computed(() => issueTotal(scanResult.value)),
    sheet,
    error,
    refreshLists,
    useSample,
    selectList,
    go,
    step(delta) {
      go(index.value + delta)
    },
    search: (query) =>
      searchRows(labels.value, query).map((at) => ({ index: at, label: labels.value[at] ?? '' })),
    showRows,
    openHit(issue, hit) {
      go(hit.row)
      studio.selection.select(issue.elementId)
      sheet.value = null
    },
    dispose() {
      disposed = true
      clearTimeout(timer)
      loadAbort?.abort()
      stopRows()
      stopDoc()
      scanner.dispose()
    },
  }
}

const key: InjectionKey<RowPreview> = Symbol('row-preview')

export function provideRowPreview(preview: RowPreview): void {
  provide(key, preview)
}

export function useRowPreview(): RowPreview {
  const preview = inject(key, null)
  if (!preview) throw new Error('useRowPreview() is only available inside the design studio')
  return preview
}
