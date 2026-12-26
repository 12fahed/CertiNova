<script setup lang="ts">
import { computed } from 'vue'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Group,
  Trash2,
  Ungroup,
} from '@lucide/vue'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { arrangeUnits, selectedElements, type AlignKind } from '@/lib/design/arrange.ts'

/** Align, distribute, group, order, duplicate and delete for the selection. */
const studio = useStudio()
const { actions, selection } = studio
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl+'

const elements = computed(() => {
  const doc = studio.session.document.value
  return doc ? selectedElements(doc, selection.ids.value) : []
})
const movable = computed(() => elements.value.filter((e) => !e.locked).map((e) => e.id))
const units = computed(() => {
  const doc = studio.session.document.value
  return doc ? arrangeUnits(doc, movable.value).length : 0
})
const grouped = computed(() => elements.value.some((e) => e.group !== undefined))
const editable = computed(() => studio.editable.value)

const aligns: { kind: AlignKind; label: string; icon: unknown }[] = [
  { kind: 'left', label: 'Align left', icon: AlignStartVertical },
  { kind: 'center', label: 'Align centre', icon: AlignCenterVertical },
  { kind: 'right', label: 'Align right', icon: AlignEndVertical },
  { kind: 'top', label: 'Align top', icon: AlignStartHorizontal },
  { kind: 'middle', label: 'Align middle', icon: AlignCenterHorizontal },
  { kind: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
]

const button =
  'flex h-8 items-center justify-center gap-1.5 rounded-lg text-[13px] text-ink-soft hover:bg-sand hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40'
</script>

<template>
  <div class="flex flex-col gap-2" data-testid="arrange">
    <span class="text-[13px] font-medium">
      Arrange
      <span class="font-normal text-muted-foreground">
        · {{ units <= 1 ? 'to the page' : 'to each other' }}
      </span>
    </span>
    <div class="grid grid-cols-8 gap-0.5 rounded-[10px] bg-sand p-1">
      <button
        v-for="align in aligns"
        :key="align.kind"
        type="button"
        :class="button"
        :aria-label="units <= 1 ? `${align.label} to the page` : align.label"
        :title="units <= 1 ? `${align.label} to the page` : align.label"
        :disabled="!editable || units === 0"
        @click="actions.align(align.kind)"
      >
        <component :is="align.icon" class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="button"
        aria-label="Distribute horizontally"
        title="Distribute horizontally (3 or more)"
        :disabled="!editable || units < 3"
        @click="actions.distribute('horizontal')"
      >
        <AlignHorizontalDistributeCenter class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="button"
        aria-label="Distribute vertically"
        title="Distribute vertically (3 or more)"
        :disabled="!editable || units < 3"
        @click="actions.distribute('vertical')"
      >
        <AlignVerticalDistributeCenter class="size-4" aria-hidden="true" />
      </button>
    </div>
    <div class="grid grid-cols-4 gap-0.5">
      <button
        type="button"
        :class="button"
        title="Bring to front"
        aria-label="Bring to front"
        :disabled="!editable"
        @click="actions.reorder('front')"
      >
        <ArrowUpToLine class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="button"
        :title="`Bring forward (${mod}])`"
        aria-label="Bring forward"
        :disabled="!editable"
        @click="actions.reorder('forward')"
      >
        <ArrowUp class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="button"
        :title="`Send backward (${mod}[)`"
        aria-label="Send backward"
        :disabled="!editable"
        @click="actions.reorder('backward')"
      >
        <ArrowDown class="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        :class="button"
        title="Send to back"
        aria-label="Send to back"
        :disabled="!editable"
        @click="actions.reorder('back')"
      >
        <ArrowDownToLine class="size-4" aria-hidden="true" />
      </button>
    </div>
    <div class="flex flex-wrap gap-1">
      <button
        v-if="elements.length > 1"
        type="button"
        :class="[button, 'px-2']"
        :title="`Group (${mod}G)`"
        :disabled="!editable"
        @click="actions.group()"
      >
        <Group class="size-4" aria-hidden="true" />
        Group
      </button>
      <button
        v-if="grouped"
        type="button"
        :class="[button, 'px-2']"
        :title="`Ungroup (${mod}⇧G)`"
        :disabled="!editable"
        @click="actions.ungroup()"
      >
        <Ungroup class="size-4" aria-hidden="true" />
        Ungroup
      </button>
      <button
        type="button"
        :class="[button, 'px-2']"
        :title="`Duplicate (${mod}D)`"
        :disabled="!editable"
        @click="actions.duplicate()"
      >
        <Copy class="size-4" aria-hidden="true" />
        Duplicate
      </button>
      <button
        type="button"
        :class="[button, 'px-2 hover:text-bad']"
        title="Delete (Delete)"
        :disabled="!editable"
        @click="actions.remove()"
      >
        <Trash2 class="size-4" aria-hidden="true" />
        Delete
      </button>
    </div>
  </div>
</template>
