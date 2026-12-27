import { computed, ref, shallowRef, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { DataSource, RecipientList, RecipientPhoto } from '@certinova/storage'
import { errorMessage } from '@/lib/errors.ts'
import { issueRows, type IssueListRow, type IssueRows } from '@/lib/issue/rows.ts'
import { labelsFrom, type LabelOf } from '@/lib/recipients/checks.ts'
import { projectDesigns, type ProjectDesign } from '@/lib/recipients/list-model.ts'
import { createPhotoResolver, type PhotoResolver } from '@/lib/recipients/photo-source.ts'

export interface DesignChoice extends ProjectDesign {
  /** Latest saved version number, null before the first. */
  readonly version: number | null
}

export interface IssueSourcesOptions {
  readonly data: DataSource
  readonly projectId: string
  /** From the route: preferred design and list. */
  readonly designId?: string | null
  readonly listId?: string | null
  /** Rows picked on the recipients screen, for `listId`. */
  readonly selection?: ReadonlySet<string> | null
}

export interface IssueSources {
  readonly status: Ref<'loading' | 'ready' | 'error'>
  readonly error: ShallowRef<string | null>
  readonly projectTitle: Ref<string>
  readonly designs: ShallowRef<readonly DesignChoice[]>
  readonly lists: ShallowRef<readonly RecipientList[]>
  readonly designId: Ref<string | null>
  readonly listId: Ref<string | null>
  readonly design: ComputedRef<DesignChoice | null>
  readonly list: ComputedRef<RecipientList | null>
  /** Rows of the chosen list are loading. */
  readonly loadingRows: Ref<boolean>
  readonly selection: ShallowRef<ReadonlySet<string> | null>
  readonly rows: ComputedRef<IssueRows | null>
  readonly photos: ComputedRef<PhotoResolver>
  readonly labelOf: ComputedRef<LabelOf>
  load(): Promise<void>
  /** Issue the whole list instead of the selection. */
  clearSelection(): void
}

const PAGE = 5_000
const newest = <T extends { updatedAt: number }>(items: readonly T[]) =>
  [...items].sort((a, b) => b.updatedAt - a.updatedAt)

/** The designs and lists to pick from, the chosen list's rows, and which rows are ready. */
export function createIssueSources(options: IssueSourcesOptions): IssueSources {
  const { data, projectId } = options
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const error = shallowRef<string | null>(null)
  const projectTitle = ref('')
  const designs = shallowRef<readonly DesignChoice[]>([])
  const lists = shallowRef<readonly RecipientList[]>([])
  const designId = ref<string | null>(null)
  const listId = ref<string | null>(null)
  const listRows = shallowRef<readonly IssueListRow[]>([])
  const listPhotos = shallowRef<readonly RecipientPhoto[]>([])
  const rowsFor = ref<string | null>(null)
  const loadingRows = ref(false)
  const selection = shallowRef<ReadonlySet<string> | null>(null)
  let selectionList: string | null = options.selection ? (options.listId ?? null) : null
  let seq = 0

  const design = computed(() => designs.value.find((d) => d.id === designId.value) ?? null)
  const list = computed(() => lists.value.find((l) => l.id === listId.value) ?? null)
  const photos = computed(() => createPhotoResolver(listPhotos.value))
  const labelOf = computed(() => labelsFrom(design.value?.document.fields ?? []))

  const rows = computed<IssueRows | null>(() => {
    const d = design.value
    const l = list.value
    if (!d || !l || rowsFor.value !== l.id) return null
    return issueRows({
      design: d.document,
      list: l,
      rows: listRows.value,
      photos: listPhotos.value,
      selection: selectionList === l.id ? selection.value : null,
    })
  })

  async function readRows(id: string): Promise<IssueListRow[]> {
    const out: IssueListRow[] = []
    for (;;) {
      const page = await data.recipients.rows(id, { offset: out.length, limit: PAGE })
      for (const row of page) out.push({ id: row.id, values: row.values })
      if (page.length < PAGE) return out
    }
  }

  watch(listId, async (id) => {
    const run = ++seq
    rowsFor.value = null
    if (!id) return
    loadingRows.value = true
    try {
      const [loaded, loadedPhotos] = await Promise.all([readRows(id), data.recipients.photos(id)])
      if (run !== seq) return
      listRows.value = loaded
      listPhotos.value = loadedPhotos
      rowsFor.value = id
    } catch (cause) {
      if (run === seq) error.value = errorMessage(cause)
    } finally {
      if (run === seq) loadingRows.value = false
    }
  })

  async function load(): Promise<void> {
    status.value = 'loading'
    try {
      const [project, storedDesigns, storedLists] = await Promise.all([
        data.projects.get(projectId),
        data.designs.list(projectId),
        data.recipients.lists(projectId),
      ])
      if (!project) throw new Error('missing project')
      const parsed = projectDesigns(newest(storedDesigns))
      const versions = await Promise.all(parsed.map((d) => data.designVersions.list(d.id)))
      projectTitle.value = project.name
      designs.value = parsed.map((d, i) => ({ ...d, version: versions[i]?.[0]?.number ?? null }))
      lists.value = newest(storedLists.filter((l) => l.purgedAt === null))
      const pick = <T extends { id: string }>(items: readonly T[], wanted?: string | null) =>
        (items.find((item) => item.id === wanted) ?? items[0])?.id ?? null
      designId.value = pick(designs.value, options.designId)
      listId.value = pick(lists.value, options.listId)
      if (selectionList !== null && selectionList === listId.value) {
        selection.value = options.selection ?? null
      } else selectionList = null
      status.value = 'ready'
    } catch (cause) {
      error.value = errorMessage(cause)
      status.value = 'error'
    }
  }

  return {
    status,
    error,
    projectTitle,
    designs,
    lists,
    designId,
    listId,
    design,
    list,
    loadingRows,
    selection,
    rows,
    photos,
    labelOf,
    load,
    clearSelection() {
      selection.value = null
      selectionList = null
    },
  }
}
