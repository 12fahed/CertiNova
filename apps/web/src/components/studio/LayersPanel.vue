<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Eye, EyeOff, Group, Lock, LockOpen, TriangleAlert } from '@lucide/vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import type { Element } from '@certinova/render'
import { backgroundLabel, elementNote, elementTag } from '@/lib/design/describe.ts'
import { VERIFY_QR_SIGN_IN } from '@/lib/design/verify-qr.ts'
import {
  dropIndex,
  layerRows,
  rangeBetween,
  rowIds,
  type LayerRow,
} from '@/lib/studio/layer-rows.ts'
import { issueCounts } from '@/lib/studio/warnings.ts'
import { cn } from '@/lib/utils.ts'

/**
 * P4.3 Layers: top first, with groups nested. Click selects, Shift-click a range, Ctrl or Cmd
 * toggles; drag to reorder; double-click renames; eye and lock per row. This list is the
 * keyboard-accessible way to select layers, including locked ones.
 */
const studio = useStudio()
const { session, selection, actions } = studio

const rows = computed(() => {
  const doc = session.document.value
  return doc ? layerRows(doc) : []
})
const background = computed(() => {
  const page = session.document.value?.page
  return page ? backgroundLabel(page.background) : ''
})
const issues = computed(() => issueCounts(studio.report.value))
const totalIssues = computed(() => [...issues.value.values()].reduce((a, b) => a + b, 0))

let anchor: string | null = null

function onSelect(row: LayerRow, event: MouseEvent): void {
  const ids = rowIds(row)
  const first = ids[0]!
  if (event.shiftKey && anchor && row.kind === 'element') {
    selection.set([
      ...new Set([...selection.ids.value, ...rangeBetween(rows.value, anchor, first)]),
    ])
    return
  }
  if (event.ctrlKey || event.metaKey) {
    const all = ids.every((id) => selection.has(id))
    selection.set(
      all
        ? selection.ids.value.filter((id) => !ids.includes(id))
        : [...selection.ids.value, ...ids],
    )
  } else {
    selection.set(ids)
  }
  anchor = first
}

const selectedRow = (row: LayerRow) => rowIds(row).every((id) => selection.has(id))

/** A hidden verification QR may only be shown with verifiable certificates. */
function showBlocked(element: Element): boolean {
  return (
    element.hidden && element.type === 'qr' && element.kind === 'verify' && !studio.verifiable.value
  )
}

function toggleHidden(row: LayerRow): void {
  const ids = rowIds(row)
  const members = row.kind === 'group' ? row.members : [row.element]
  actions.setHidden(ids, !members.every((m) => m.hidden))
}

function toggleLocked(row: LayerRow): void {
  const members = row.kind === 'group' ? row.members : [row.element]
  actions.setLocked(rowIds(row), !members.every((m) => m.locked))
}

const flags = (row: LayerRow) => {
  const members = row.kind === 'group' ? row.members : [row.element]
  return {
    hidden: members.every((m) => m.hidden),
    locked: members.every((m) => m.locked),
    blocked: members.some(showBlocked),
  }
}

const rowName = (row: LayerRow) => (row.kind === 'group' ? 'Group' : row.element.name || 'Unnamed')
const rowKey = (row: LayerRow) => (row.kind === 'group' ? `g:${row.group}` : row.element.id)

// Inline rename.
const renaming = ref<string | null>(null)
const draft = ref('')
async function startRename(row: LayerRow): Promise<void> {
  if (row.kind !== 'element' || !studio.editable.value) return
  renaming.value = row.element.id
  draft.value = row.element.name
  await nextTick()
  const input = document.querySelector<HTMLInputElement>(`[data-rename="${row.element.id}"]`)
  input?.focus()
  input?.select()
}
function finishRename(commit: boolean): void {
  const id = renaming.value
  renaming.value = null
  if (!commit || !id) return
  const current = session.document.value?.elements.find((e) => e.id === id)
  if (current && current.name !== draft.value) actions.rename(id, draft.value)
}

// Drag to reorder.
const dragging = ref<string[] | null>(null)
const dropTarget = ref<{ key: string; place: 'above' | 'below' } | null>(null)

function onDragStart(row: LayerRow, event: DragEvent): void {
  const ids = rowIds(row)
  const block = selectedRow(row) ? [...selection.ids.value] : ids
  dragging.value = block
  event.dataTransfer?.setData('text/plain', block.join(','))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function onDragOver(row: LayerRow, event: DragEvent): void {
  if (!dragging.value) return
  event.preventDefault()
  const target = event.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  const place = event.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
  dropTarget.value = { key: rowKey(row), place }
}
function onDrop(row: LayerRow, event: DragEvent): void {
  event.preventDefault()
  const doc = session.document.value
  const block = dragging.value
  const place = dropTarget.value?.place ?? 'above'
  dragging.value = null
  dropTarget.value = null
  if (!doc || !block || rowIds(row).some((id) => block.includes(id))) return
  actions.moveTo(block, dropIndex(doc, block, rowIds(row), place))
}
function onDragEnd(): void {
  dragging.value = null
  dropTarget.value = null
}

const iconButton =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-oat hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40'
</script>

<template>
  <section class="flex min-h-0 flex-col gap-1.5" aria-labelledby="studio-layers-heading">
    <div class="mb-1 flex items-center justify-between">
      <h2
        id="studio-layers-heading"
        class="text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase"
      >
        Layers
      </h2>
      <span
        v-if="totalIssues > 0"
        class="flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn"
        data-testid="issues-summary"
      >
        <TriangleAlert class="size-3" aria-hidden="true" />
        {{ totalIssues }} {{ totalIssues === 1 ? 'issue' : 'issues' }}
      </span>
    </div>
    <ul class="flex flex-col gap-0.5" data-testid="layers">
      <li
        v-for="row in rows"
        :key="rowKey(row)"
        :draggable="studio.editable.value && renaming === null"
        :class="
          cn(
            'group/row relative flex h-9 items-center rounded-lg pr-1 hover:bg-sand',
            selectedRow(row) && 'bg-brand-soft ring-1 ring-input ring-inset hover:bg-brand-soft',
            row.kind === 'element' && row.depth === 1 && 'ml-4',
            dragging &&
              dropTarget?.key === rowKey(row) &&
              dropTarget.place === 'above' &&
              'shadow-[inset_0_2px_0_var(--brand)]',
            dragging &&
              dropTarget?.key === rowKey(row) &&
              dropTarget.place === 'below' &&
              'shadow-[inset_0_-2px_0_var(--brand)]',
          )
        "
        :data-layer="row.kind === 'element' ? row.element.id : `group:${row.group}`"
        @dragstart="onDragStart(row, $event)"
        @dragover="onDragOver(row, $event)"
        @drop="onDrop(row, $event)"
        @dragend="onDragEnd"
      >
        <input
          v-if="row.kind === 'element' && renaming === row.element.id"
          v-model="draft"
          :data-rename="row.element.id"
          maxlength="200"
          aria-label="Layer name"
          class="ml-1 h-7 min-w-0 flex-1 rounded-md border border-input bg-surface px-2 text-[13px]"
          @keydown.enter.prevent="finishRename(true)"
          @keydown.escape.prevent.stop="finishRename(false)"
          @blur="finishRename(true)"
        />
        <button
          v-else
          type="button"
          :aria-pressed="selectedRow(row)"
          class="flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :class="flags(row).hidden && 'text-muted-foreground'"
          @click="onSelect(row, $event)"
          @dblclick="startRename(row)"
          @keydown.f2.prevent="startRename(row)"
        >
          <span class="w-[22px] shrink-0 font-mono text-[11px] text-muted-foreground">
            <Group v-if="row.kind === 'group'" class="size-3.5" aria-hidden="true" />
            <template v-else>{{ elementTag(row.element) }}</template>
          </span>
          <span class="min-w-0 flex-1 truncate">{{ rowName(row) }}</span>
          <span
            v-if="row.kind === 'element' && issues.get(row.element.id)"
            class="flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-warn"
            role="img"
            :aria-label="`${issues.get(row.element.id)} ${issues.get(row.element.id) === 1 ? 'issue' : 'issues'}`"
          >
            <TriangleAlert class="size-3" aria-hidden="true" />
          </span>
          <span
            v-else-if="row.kind === 'element'"
            class="max-w-[45%] shrink-0 truncate text-[11px] text-muted-foreground group-focus-within/row:hidden group-hover/row:hidden"
          >
            {{ elementNote(row.element) }}
          </span>
        </button>
        <div
          class="shrink-0 items-center"
          :class="
            flags(row).hidden || flags(row).locked
              ? 'flex'
              : 'hidden group-focus-within/row:flex group-hover/row:flex'
          "
        >
          <Tooltip v-if="flags(row).blocked">
            <TooltipTrigger as-child>
              <button
                type="button"
                aria-disabled="true"
                :class="iconButton"
                :aria-label="`Show ${rowName(row)}: ${VERIFY_QR_SIGN_IN}`"
              >
                <EyeOff class="size-3.5" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ VERIFY_QR_SIGN_IN }}</TooltipContent>
          </Tooltip>
          <button
            v-else
            type="button"
            :class="iconButton"
            :disabled="!studio.editable.value"
            :aria-label="`${flags(row).hidden ? 'Show' : 'Hide'} ${rowName(row)}`"
            :aria-pressed="flags(row).hidden"
            @click="toggleHidden(row)"
          >
            <EyeOff v-if="flags(row).hidden" class="size-3.5" aria-hidden="true" />
            <Eye v-else class="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            :class="iconButton"
            :disabled="!studio.editable.value"
            :aria-label="`${flags(row).locked ? 'Unlock' : 'Lock'} ${rowName(row)}`"
            :aria-pressed="flags(row).locked"
            @click="toggleLocked(row)"
          >
            <Lock v-if="flags(row).locked" class="size-3.5" aria-hidden="true" />
            <LockOpen v-else class="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </li>
      <li>
        <button
          type="button"
          :aria-pressed="selection.ids.value.length === 0"
          :class="
            cn(
              'flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] hover:bg-sand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              selection.ids.value.length === 0 && 'bg-sand',
            )
          "
          @click="selection.clear()"
        >
          <span class="w-[22px] font-mono text-[11px] text-muted-foreground">BG</span>
          <span class="shrink-0">Page</span>
          <span class="min-w-0 flex-1 truncate text-right text-[11px] text-muted-foreground">
            {{ background }}
          </span>
        </button>
      </li>
    </ul>
    <p class="text-[11px] leading-snug text-muted-foreground">
      Drag to reorder, or use Ctrl [ and Ctrl ]. Double-click to rename.
    </p>
  </section>
</template>
