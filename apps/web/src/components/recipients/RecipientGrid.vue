<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { Ellipsis, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { RecipientFieldMap } from '@certinova/storage'
import { Badge } from '@/components/ui/badge/index.ts'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import type { ListRow } from '@/composables/recipients/useRecipientList.ts'
import { problemText, type LabelOf, type RowProblem } from '@/lib/recipients/checks.ts'
import {
  between,
  keyMove,
  moveCell,
  typedCharacter,
  type CellAt,
  type GridMove,
} from '@/lib/recipients/grid-nav.ts'
import { fieldTag } from '@/lib/recipients/field-tag.ts'
import { columnsByField } from '@/lib/recipients/match.ts'
import type { PhotoUrls } from '@/lib/recipients/photo-urls.ts'
import { cn } from '@/lib/utils.ts'
import PhotoThumb from './PhotoThumb.vue'

/**
 * P5.5: the rows, virtualised for 50,000. A spreadsheet-like grid: arrows move, Enter or F2 or
 * typing edits, Enter and Tab save and move on, Escape cancels.
 */
const props = withDefaults(
  defineProps<{
    columns: readonly string[]
    rows: readonly ListRow[]
    /** Indices into `rows` to show, in order. */
    visible: readonly number[]
    fieldMap: RecipientFieldMap
    problems: ReadonlyMap<number, readonly RowProblem[]>
    labelOf: LabelOf
    photoColumn?: string | null
    /** The thumbnail key for a photo file name, or null when no photo matches. */
    photoKey?: ((value: string) => string | null) | null
    photoUrls?: PhotoUrls | null
    editable?: boolean
  }>(),
  { photoColumn: null, photoKey: null, photoUrls: null, editable: true },
)
const selected = defineModel<ReadonlySet<string>>('selected', { required: true })
const emit = defineEmits<{
  edit: [index: number, column: string, value: string]
  'rename-column': [column: string]
  'delete-column': [column: string]
  'add-column': []
}>()

const ROW = 40
const HEADER = 40
const uid = useId()
const scroller = ref<HTMLElement | null>(null)

const widths = computed(() => [
  44,
  64,
  ...props.columns.map((column) => (column === props.photoColumn ? 224 : 184)),
  240,
  48,
])
const template = computed(() => widths.value.map((w) => `${w}px`).join(' '))
const totalWidth = computed(() => widths.value.reduce((sum, w) => sum + w, 0))
const byField = computed(() => columnsByField(props.fieldMap))

const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.visible.length,
    getScrollElement: () => scroller.value,
    estimateSize: () => ROW,
    overscan: 10,
    scrollMargin: HEADER,
    scrollPaddingStart: HEADER,
    getItemKey: (pos: number) => props.rows[props.visible[pos] ?? -1]?.id ?? pos,
  })),
)
const items = computed(() => virtualizer.value.getVirtualItems())
const totalSize = computed(() => virtualizer.value.getTotalSize())

// The active cell follows its row by ID, so filters and deletions do not move it to another row.
const active = ref<{ id: string; col: number } | null>(null)
const editing = ref(false)
const draft = ref('')
let editor: HTMLInputElement | null = null
let anchor: number | null = null

const rowAt = (pos: number): ListRow | undefined => props.rows[props.visible[pos] ?? -1]
const posOf = (id: string): number => props.visible.findIndex((i) => props.rows[i]?.id === id)
const activeAt = computed<CellAt>(() => {
  const current = active.value
  const pos = current ? posOf(current.id) : -1
  return { pos: pos < 0 ? 0 : pos, col: current?.col ?? 0 }
})
const isActive = (pos: number, col: number): boolean =>
  activeAt.value.pos === pos && activeAt.value.col === col
const isEditing = (pos: number, col: number): boolean => editing.value && isActive(pos, col)
const cellId = (pos: number, col: number): string => `${uid}-${pos}-${col}`

watch(
  () => props.columns.length,
  (count) => {
    if (active.value && active.value.col >= count) {
      active.value = { ...active.value, col: Math.max(0, count - 1) }
    }
  },
)

function valueAt(pos: number, col: number): string {
  const column = props.columns[col]
  return column === undefined ? '' : (rowAt(pos)?.values[column] ?? '')
}

function problemsOf(pos: number): readonly RowProblem[] {
  const index = props.visible[pos]
  const list = index === undefined ? undefined : props.problems.get(index)
  if (!list) return []
  return [...list].sort((a, b) => Number(b.blocks) - Number(a.blocks))
}

function moreProblems(pos: number): string {
  return problemsOf(pos)
    .slice(1)
    .map((problem) => problemText(problem, props.labelOf))
    .join(', ')
}

/** A blocking problem shown on the cell itself: a missing value or a photo with no match. */
function cellProblem(pos: number, column: string): 'missing' | 'missing-photo' | null {
  for (const problem of problemsOf(pos)) {
    if (problem.kind === 'duplicate') continue
    if (byField.value.get(problem.field) === column) return problem.kind
  }
  return null
}

async function focusCell(at: CellAt): Promise<void> {
  const row = rowAt(at.pos)
  if (!row) return
  active.value = { id: row.id, col: at.col }
  virtualizer.value.scrollToIndex(at.pos, { align: 'auto' })
  for (let attempt = 0; attempt < 4; attempt++) {
    await nextTick()
    const element = document.getElementById(cellId(at.pos, at.col))
    if (element) {
      element.focus({ preventScroll: true })
      element.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      return
    }
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
  }
}

function go(move: GridMove): Promise<void> {
  const size = { rows: props.visible.length, cols: props.columns.length }
  return focusCell(moveCell(activeAt.value, move, size))
}

async function startEdit(pos: number, col: number, typed: string | null = null): Promise<void> {
  if (!props.editable || !rowAt(pos) || props.columns[col] === undefined) return
  await focusCell({ pos, col })
  draft.value = typed ?? valueAt(pos, col)
  editing.value = true
  await nextTick()
  editor?.focus()
  if (typed === null) editor?.select()
}

/** Saves the open edit. Returns false when nothing was being edited. */
function commit(): boolean {
  if (!editing.value) return false
  editing.value = false
  const { pos, col } = activeAt.value
  const index = props.visible[pos]
  const column = props.columns[col]
  if (index !== undefined && column !== undefined && draft.value !== valueAt(pos, col)) {
    emit('edit', index, column, draft.value)
  }
  return true
}

function cancel(): void {
  editing.value = false
  void focusCell(activeAt.value)
}

function onCellKey(event: KeyboardEvent, pos: number, col: number): void {
  // Keys typed in the editor bubble up here; the editor handles them.
  if (editing.value || event.target !== event.currentTarget) return
  const move = keyMove(event)
  if (move) {
    event.preventDefault()
    void go(move)
    return
  }
  if (event.key === 'Enter' || event.key === 'F2') {
    event.preventDefault()
    void startEdit(pos, col)
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    const index = props.visible[pos]
    const column = props.columns[col]
    if (props.editable && index !== undefined && column !== undefined && valueAt(pos, col)) {
      emit('edit', index, column, '')
    }
  } else if (event.key === ' ' && event.shiftKey) {
    event.preventDefault()
    toggleRow(pos, false)
  } else {
    const typed = typedCharacter(event)
    if (typed !== null && props.editable) {
      event.preventDefault()
      void startEdit(pos, col, typed)
    }
  }
}

function onEditorKey(event: KeyboardEvent): void {
  const move: GridMove | null =
    event.key === 'Enter'
      ? event.shiftKey
        ? 'up'
        : 'down'
      : event.key === 'Tab'
        ? event.shiftKey
          ? 'prev'
          : 'next'
        : event.key === 'ArrowUp'
          ? 'up'
          : event.key === 'ArrowDown'
            ? 'down'
            : null
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancel()
  } else if (move) {
    event.preventDefault()
    commit()
    void go(move)
  }
}

function onEditorBlur(): void {
  commit()
}

function setEditor(element: unknown): void {
  editor = element instanceof HTMLInputElement ? element : null
}

function onCellClick(pos: number, col: number): void {
  if (isEditing(pos, col)) return
  commit()
  void startEdit(pos, col)
}

function toggleRow(pos: number, range: boolean): void {
  const row = rowAt(pos)
  if (!row) return
  const next = new Set(selected.value)
  const on = !next.has(row.id)
  const positions = range && anchor !== null ? between(anchor, pos) : [pos]
  for (const at of positions) {
    const id = rowAt(at)?.id
    if (id === undefined) continue
    if (on) next.add(id)
    else next.delete(id)
  }
  anchor = pos
  selected.value = next
}

// The browser toggles the clicked box itself, which matches the new selection.
function onCheck(event: MouseEvent, pos: number): void {
  toggleRow(pos, event.shiftKey)
}

const allShownSelected = computed(
  () =>
    props.visible.length > 0 &&
    props.visible.every((i) => selected.value.has(props.rows[i]?.id ?? '')),
)

function toggleAll(): void {
  if (allShownSelected.value) {
    const next = new Set(selected.value)
    for (const i of props.visible) next.delete(props.rows[i]?.id ?? '')
    selected.value = next
  } else {
    const next = new Set(selected.value)
    for (const i of props.visible) {
      const id = props.rows[i]?.id
      if (id) next.add(id)
    }
    selected.value = next
  }
}

function photoKeyOf(value: string): string | null {
  return value && props.photoKey ? props.photoKey(value) : null
}

defineExpose({
  /** Focuses a row by its index in `rows`, and edits its first cell. */
  async editRow(index: number): Promise<void> {
    await nextTick()
    const pos = props.visible.indexOf(index)
    if (pos >= 0) await startEdit(pos, 0)
  },
  commit,
})
</script>

<template>
  <div
    ref="scroller"
    role="grid"
    aria-label="Recipients"
    aria-multiselectable="true"
    :aria-rowcount="visible.length + 1"
    :aria-colcount="columns.length + (editable ? 4 : 3)"
    class="relative min-h-0 flex-1 overflow-auto rounded-xl border bg-surface text-sm"
    data-testid="recipient-grid"
  >
    <div :style="{ width: `${totalWidth}px`, minWidth: '100%' }">
      <div
        role="row"
        aria-rowindex="1"
        class="sticky top-0 z-10 grid h-10 border-b bg-background text-xs font-semibold text-muted-foreground"
        :style="{ gridTemplateColumns: template }"
      >
        <div role="columnheader" aria-colindex="1" class="grid place-items-center">
          <input
            type="checkbox"
            class="size-4 accent-primary"
            :checked="allShownSelected"
            :disabled="visible.length === 0"
            aria-label="Select all shown rows"
            @change="toggleAll"
          />
        </div>
        <div role="columnheader" aria-colindex="2" class="flex items-center px-3">#</div>
        <div
          v-for="(column, col) in columns"
          :key="column"
          role="columnheader"
          :aria-colindex="col + 3"
          class="flex min-w-0 items-center gap-1.5 border-l border-hairline pr-1 pl-3"
        >
          <span class="truncate text-foreground" :title="column">{{ column }}</span>
          <span v-if="fieldMap[column]" class="shrink-0 font-mono font-normal text-brand-ink">
            {{ fieldTag(fieldMap[column]!) }}
          </span>
          <DropdownMenu v-if="editable">
            <DropdownMenuTrigger
              :aria-label="`Actions for column ${column}`"
              class="ml-auto grid size-7 shrink-0 place-items-center rounded-md text-ink-soft hover:bg-sand data-[state=open]:bg-sand"
            >
              <Ellipsis class="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="min-w-40">
              <DropdownMenuItem @select="emit('rename-column', column)">
                <Pencil aria-hidden="true" />
                Rename column
              </DropdownMenuItem>
              <DropdownMenuItem
                class="text-bad data-[highlighted]:bg-bad-soft"
                @select="emit('delete-column', column)"
              >
                <Trash2 aria-hidden="true" />
                Delete column
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div
          role="columnheader"
          :aria-colindex="columns.length + 3"
          class="flex items-center border-l border-hairline px-3"
        >
          Problem
        </div>
        <div
          :role="editable ? 'columnheader' : undefined"
          :aria-colindex="editable ? columns.length + 4 : undefined"
          class="grid place-items-center border-l border-hairline"
        >
          <button
            v-if="editable"
            type="button"
            class="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-sand"
            aria-label="Add column"
            @click="emit('add-column')"
          >
            <Plus class="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div class="relative" :style="{ height: `${totalSize}px` }">
        <div
          v-for="item in items"
          :key="item.key as string"
          role="row"
          :aria-rowindex="item.index + 2"
          :aria-selected="selected.has(rowAt(item.index)?.id ?? '')"
          :class="
            cn(
              'absolute top-0 left-0 grid w-full border-b border-hairline',
              selected.has(rowAt(item.index)?.id ?? '') && 'bg-sand/70',
            )
          "
          :style="{
            height: `${ROW}px`,
            transform: `translateY(${item.start - HEADER}px)`,
            gridTemplateColumns: template,
          }"
        >
          <div role="gridcell" aria-colindex="1" class="grid place-items-center">
            <input
              type="checkbox"
              tabindex="-1"
              class="size-4 accent-primary"
              :checked="selected.has(rowAt(item.index)?.id ?? '')"
              :aria-label="`Select row ${(visible[item.index] ?? 0) + 1}`"
              @click="onCheck($event, item.index)"
            />
          </div>
          <div
            role="gridcell"
            aria-colindex="2"
            class="flex items-center px-3 font-mono text-xs text-muted-foreground"
          >
            {{ (visible[item.index] ?? 0) + 1 }}
          </div>
          <div
            v-for="(column, col) in columns"
            :id="cellId(item.index, col)"
            :key="column"
            role="gridcell"
            :aria-colindex="col + 3"
            :tabindex="isActive(item.index, col) ? 0 : -1"
            :aria-invalid="cellProblem(item.index, column) ? 'true' : undefined"
            :class="
              cn(
                'flex min-w-0 cursor-text items-center gap-2 border-l border-hairline px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                cellProblem(item.index, column) && 'bg-bad-soft text-bad',
              )
            "
            @click="onCellClick(item.index, col)"
            @keydown="onCellKey($event, item.index, col)"
          >
            <input
              v-if="isEditing(item.index, col)"
              :ref="setEditor"
              v-model="draft"
              class="h-8 w-full min-w-0 rounded-md border border-ring bg-surface px-2 text-sm text-foreground outline-none"
              :aria-label="`${column}, row ${(visible[item.index] ?? 0) + 1}`"
              @keydown="onEditorKey"
              @blur="onEditorBlur"
              @click.stop
            />
            <template v-else>
              <PhotoThumb
                v-if="
                  column === photoColumn &&
                  photoUrls &&
                  photoKeyOf(valueAt(item.index, col)) !== null
                "
                :photo-key="photoKeyOf(valueAt(item.index, col))!"
                :urls="photoUrls"
              />
              <span v-if="valueAt(item.index, col)" class="truncate">
                {{ valueAt(item.index, col) }}
              </span>
              <span
                v-else-if="cellProblem(item.index, column)"
                class="truncate text-xs font-medium"
              >
                Click to add
              </span>
            </template>
          </div>
          <div
            role="gridcell"
            :aria-colindex="columns.length + 3"
            class="flex min-w-0 items-center gap-1 overflow-hidden border-l border-hairline px-3"
          >
            <Badge
              v-for="(problem, n) in problemsOf(item.index).slice(0, 1)"
              :key="n"
              :tone="problem.blocks ? 'bad' : 'warn'"
            >
              {{ problemText(problem, labelOf) }}
            </Badge>
            <Badge
              v-if="problemsOf(item.index).length > 1"
              tone="neutral"
              :title="moreProblems(item.index)"
            >
              <span aria-hidden="true">+{{ problemsOf(item.index).length - 1 }}</span>
              <span class="sr-only">{{ moreProblems(item.index) }}</span>
            </Badge>
          </div>
          <div aria-hidden="true" class="border-l border-hairline" />
        </div>
      </div>
      <p
        v-if="visible.length === 0"
        class="sticky left-0 p-6 text-sm text-muted-foreground"
        role="status"
      >
        <slot name="empty">No rows.</slot>
      </p>
    </div>
  </div>
</template>
