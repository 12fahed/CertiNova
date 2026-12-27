<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { Award, Plus, Search, Trash2, Upload } from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import NameDialog from '@/components/common/NameDialog.vue'
import ChecksPanel from '@/components/recipients/ChecksPanel.vue'
import ImportDialog from '@/components/recipients/ImportDialog.vue'
import MatchColumns from '@/components/recipients/MatchColumns.vue'
import PhotoImportDialog from '@/components/recipients/PhotoImportDialog.vue'
import PhotosPanel from '@/components/recipients/PhotosPanel.vue'
import RecipientGrid from '@/components/recipients/RecipientGrid.vue'
import type { ImportChoice } from '@/components/recipients/types.ts'
import { Button } from '@/components/ui/button/index.ts'
import { createRecipientList } from '@/composables/recipients/useRecipientList.ts'
import ReadOnlyNotice from '@/components/teams/ReadOnlyNotice.vue'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useFocusHeading } from '@/composables/useFocusHeading.ts'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'
import { DESKTOP_QUERY, useMediaQuery } from '@/composables/useMediaQuery.ts'
import { useSession } from '@/database/session.ts'
import { plural } from '@/lib/format.ts'
import {
  leaveDetail,
  rowMatcher,
  sourceLine,
  visibleRows,
  type RowFilter,
} from '@/lib/recipients/list-model.ts'
import { setIssueSelection } from '@/lib/issue/selection.ts'
import { createPhotoUrls } from '@/lib/recipients/photo-urls.ts'
import { cn } from '@/lib/utils.ts'

/** `/projects/:projectId/recipients/:listId`: match columns, check and fix rows, add photos. */
const route = useRoute()
const router = useRouter()
const session = useSession()
const desktop = useMediaQuery(DESKTOP_QUERY)
const projectId = String(route.params['projectId'] ?? '')
const listId = String(route.params['listId'] ?? '')

const state = createRecipientList({
  data: session.db.data,
  projectId,
  listId,
  onWrite: session.invalidate,
})
void state.load()

const grid = ref<InstanceType<typeof RecipientGrid> | null>(null)
const filter = ref<RowFilter>('all')
const query = ref('')
const appliedQuery = ref('')
const selected = shallowRef<ReadonlySet<string>>(new Set())
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(query, (next) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => (appliedQuery.value = next), 200)
})

const columns = computed(() => state.list.value?.columns ?? [])
const problems = computed(() => state.checks.value.problems)
const matcher = computed(() => rowMatcher(appliedQuery.value))
const visible = computed(() => {
  const rows = state.rows.value
  const test = matcher.value
  return visibleRows(
    rows.length,
    problems.value,
    filter.value,
    test ? (i) => test(rows[i]?.values ?? {}) : null,
  )
})
const access = useWorkspaceAccess()
const editable = computed(() => desktop.value && access.value.canEdit)

const photoUrls = createPhotoUrls({
  async load(id) {
    const photo = state.photos.value.find((p) => p.id === id)
    if (!photo) return null
    const bytes = await session.db.data.recipients.photoBytes(id)
    return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: photo.mime })
  },
})
onScopeDispose(() => photoUrls.clear())
const photoKey = (value: string): string | null => {
  const found = state.photoIndex.value.lookup(value)
  return found.kind === 'match' ? found.photo.id : null
}
const showPhotos = computed(
  () => state.photoFields.value.length > 0 || state.photos.value.length > 0,
)
const photoValues = computed(() => {
  const column = state.photoColumn.value
  return column === null ? [] : state.rows.value.map((row) => row.values[column] ?? '')
})
const photoStats = computed(() => {
  if (!showPhotos.value) return null
  const index = state.photoIndex.value
  return {
    stored: state.photos.value.length,
    matched: photoValues.value.filter((value) => index.has(value)).length,
  }
})
const photoBytes = computed(() => state.photos.value.reduce((sum, photo) => sum + photo.size, 0))
const photoFieldLabel = computed(() => state.labelOf.value(state.photoFields.value[0] ?? 'photo'))

useFocusHeading(() => {
  const list = state.list.value
  if (!list) return null
  return {
    title: list.name,
    detail: sourceLine({ rowCount: state.rows.value.length, source: list.source }),
  }
})

useLeaveGuard({
  problems: () =>
    state.status.value === 'ready'
      ? leaveDetail(state.checks.value.summary, state.labelOf.value)
      : null,
})
onBeforeRouteLeave(async () => {
  grid.value?.commit()
  await state.flush()
  state.checkNow()
})
onScopeDispose(() => state.dispose())

// Dialogs
const importOpen = ref(false)
const photosOpen = ref(false)
type Pending =
  | { kind: 'add-column' }
  | { kind: 'rename-column'; column: string }
  | { kind: 'delete-column'; column: string }
  | { kind: 'delete-rows'; ids: string[] }
  | { kind: 'remove-photos' }
const dialog = shallowRef<Pending | null>(null)
const nameOpen = computed({
  get: () => dialog.value?.kind === 'add-column' || dialog.value?.kind === 'rename-column',
  set: (open) => {
    if (!open) dialog.value = null
  },
})
const confirmOpen = computed({
  get: () =>
    dialog.value?.kind === 'delete-column' ||
    dialog.value?.kind === 'delete-rows' ||
    dialog.value?.kind === 'remove-photos',
  set: (open) => {
    if (!open) dialog.value = null
  },
})
// Keeps the words while the dialog animates closed.
const shownDialog = shallowRef<Pending | null>(null)
watch(dialog, (next) => {
  if (next) shownDialog.value = next
})

const nameCopy = computed(() => {
  const d = shownDialog.value
  return d?.kind === 'rename-column'
    ? { title: 'Rename column', submit: 'Rename', initial: d.column }
    : { title: 'Add column', submit: 'Add', initial: '' }
})

async function submitName(name: string): Promise<void> {
  const d = dialog.value
  if (d?.kind === 'rename-column') await state.renameColumn(d.column, name)
  else if (d?.kind === 'add-column') await state.addColumn(name)
}

const confirmCopy = computed(() => {
  const d = shownDialog.value
  switch (d?.kind) {
    case 'delete-column':
      return {
        title: `Delete the column “${d.column}”?`,
        description: 'Its values are removed from every row of this list.',
        label: 'Delete column',
      }
    case 'delete-rows':
      return {
        title: `Delete ${plural(d.ids.length, 'row')}?`,
        description: 'They are removed from this list. Issued batches keep their own copy.',
        label: 'Delete',
      }
    default:
      return {
        title: 'Remove all photos?',
        description: 'The photos are removed from this list. Rows keep their file names.',
        label: 'Remove photos',
      }
  }
})

async function confirmAction(): Promise<void> {
  const d = dialog.value
  if (d?.kind === 'delete-column') await state.deleteColumn(d.column)
  else if (d?.kind === 'delete-rows') {
    await state.deleteRows(d.ids)
    selected.value = new Set()
  } else if (d?.kind === 'remove-photos') await state.removePhotos()
}

async function submitImport(choice: ImportChoice): Promise<void> {
  if (choice.kind !== 'table') return
  await state.importRows(choice.result, choice.mode)
  selected.value = new Set()
}

function issueSelected(): void {
  setIssueSelection(listId, selected.value)
  void router.push({
    path: `/projects/${projectId}/issue`,
    query: { list: listId, rows: 'selected' },
  })
}

async function addRow(): Promise<void> {
  filter.value = 'all'
  query.value = ''
  appliedQuery.value = ''
  const index = await state.addRow()
  if (index !== null) await grid.value?.editRow(index)
}

function onEdit(index: number, column: string, value: string): void {
  void state.updateCell(index, column, value)
}

async function addFieldColumn(field: string): Promise<void> {
  await state.addColumn(state.labelOf.value(field), field)
}
</script>

<template>
  <Teleport to="#focus-actions" defer>
    <template v-if="state.status.value === 'ready'">
      <Button v-if="editable" variant="outline" @click="importOpen = true">
        <Upload aria-hidden="true" />
        Import again
      </Button>
      <Button as-child>
        <RouterLink :to="`/projects/${projectId}`">Done</RouterLink>
      </Button>
    </template>
  </Teleport>

  <p
    v-if="state.status.value === 'loading'"
    class="p-8 text-sm text-muted-foreground"
    role="status"
  >
    Opening the list…
  </p>
  <div
    v-else-if="state.status.value !== 'ready'"
    class="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
  >
    <p class="text-sm text-bad" role="alert">
      {{
        state.status.value === 'missing'
          ? 'This list no longer exists. It may have been deleted.'
          : state.error.value
      }}
    </p>
    <Button as-child variant="outline">
      <RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink>
    </Button>
  </div>
  <div v-else class="flex flex-1 flex-wrap items-start gap-6 p-4 md:p-6">
    <ReadOnlyNotice v-if="!access.offline" class="w-full" :message="access.readOnlyReason" />
    <aside class="flex max-w-full min-w-0 flex-[1_1_340px] flex-col gap-4 lg:max-w-[360px]">
      <MatchColumns
        :columns="columns"
        :fields="state.fields.value"
        :field-map="state.fieldMap.value"
        :likely="state.likely.value"
        :required="state.requirements.value.required"
        :label-of="state.labelOf.value"
        :design-link="`/projects/${projectId}/design`"
        :editable="editable"
        @set-field="state.setField"
        @add-column="addFieldColumn"
      />
      <ChecksPanel
        v-model:target="state.checkTarget.value"
        :summary="state.checks.value.summary"
        :label-of="state.labelOf.value"
        :designs="state.designs.value"
        :photos="photoStats"
      />
      <PhotosPanel
        v-if="showPhotos"
        :count="state.photos.value.length"
        :bytes="photoBytes"
        :column="state.photoColumn.value"
        :field-label="photoFieldLabel"
        :editable="editable"
        @add="photosOpen = true"
        @remove="dialog = { kind: 'remove-photos' }"
      />
    </aside>

    <section class="flex min-w-0 flex-[999_1_560px] flex-col gap-3 self-stretch" aria-label="Rows">
      <div class="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="Filter rows" class="flex gap-1 rounded-[10px] bg-sand p-1">
          <button
            v-for="tab in [
              { id: 'all', label: 'All', count: state.rows.value.length },
              { id: 'problems', label: 'Problems', count: problems.size },
            ] as const"
            :key="tab.id"
            type="button"
            :aria-pressed="filter === tab.id"
            :class="
              cn(
                'h-8 rounded-[7px] px-3 text-[13px] font-medium text-muted-foreground',
                filter === tab.id && 'bg-surface text-foreground shadow-sm',
              )
            "
            @click="filter = tab.id"
          >
            {{ tab.label }} {{ tab.count.toLocaleString('en-US') }}
          </button>
        </div>
        <Button
          v-if="selected.size > 0 && editable"
          variant="outline"
          class="text-bad"
          @click="dialog = { kind: 'delete-rows', ids: [...selected] }"
        >
          <Trash2 aria-hidden="true" />
          Delete {{ plural(selected.size, 'row') }}
        </Button>
        <Button v-if="selected.size > 0" variant="outline" @click="issueSelected">
          <Award aria-hidden="true" />
          Issue {{ plural(selected.size, 'row') }}
        </Button>
        <label
          class="ml-auto flex h-10 min-w-0 flex-[0_1_260px] items-center gap-2 rounded-lg border border-input bg-surface px-3 text-muted-foreground"
        >
          <Search class="size-4 shrink-0" aria-hidden="true" />
          <span class="sr-only">Search rows</span>
          <input
            v-model="query"
            type="search"
            placeholder="Search rows"
            class="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
          />
        </label>
        <Button v-if="editable" variant="outline" @click="addRow">
          <Plus aria-hidden="true" />
          Add row
        </Button>
      </div>
      <p
        v-if="state.error.value"
        class="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad"
        role="alert"
      >
        {{ state.error.value }}
      </p>
      <RecipientGrid
        ref="grid"
        v-model:selected="selected"
        class="h-[calc(100svh-11rem)] min-h-96 flex-none"
        :columns="columns"
        :rows="state.rows.value"
        :visible="visible"
        :field-map="state.fieldMap.value"
        :problems="problems"
        :label-of="state.labelOf.value"
        :photo-column="state.photoColumn.value"
        :photo-key="photoKey"
        :photo-urls="photoUrls"
        :editable="editable"
        @edit="onEdit"
        @rename-column="(column) => (dialog = { kind: 'rename-column', column })"
        @delete-column="(column) => (dialog = { kind: 'delete-column', column })"
        @add-column="dialog = { kind: 'add-column' }"
      >
        <template #empty>
          {{
            state.rows.value.length === 0
              ? 'No rows yet. Add a row or import a file.'
              : filter === 'problems' && !appliedQuery
                ? 'No problems. Every row can be issued.'
                : 'No rows match your search.'
          }}
        </template>
      </RecipientGrid>
    </section>
  </div>

  <ImportDialog
    v-if="state.status.value === 'ready'"
    v-model:open="importOpen"
    mode="again"
    :fields="state.fields.value"
    :columns="columns"
    :submit="submitImport"
  />
  <PhotoImportDialog
    v-if="showPhotos"
    v-model:open="photosOpen"
    :values="photoValues"
    :photos="state.photos.value"
    :store="state.addPhotos"
  />
  <NameDialog
    v-model:open="nameOpen"
    :title="nameCopy.title"
    label="Column name"
    :submit-label="nameCopy.submit"
    :initial="nameCopy.initial"
    :submit="submitName"
  />
  <ConfirmDialog
    v-model:open="confirmOpen"
    :title="confirmCopy.title"
    :description="confirmCopy.description"
    :confirm-label="confirmCopy.label"
    :confirm="confirmAction"
  />
</template>
