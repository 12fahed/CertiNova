<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, LoaderCircle } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover/index.ts'
import { useRowPreview } from '@/composables/studio/useRowPreview.ts'
import RowIssuesSheet from './RowIssuesSheet.vue'
import RowPicker from './RowPicker.vue'

/** P4.6: "Row 14 of 312 · name" with previous and next, a picker, and the scan's issue count. */
const preview = useRowPreview()
const open = ref(false)

const position = preview.position
const inList = computed(() => position.value.kind === 'row')
const index = computed(() => (position.value.kind === 'row' ? position.value.index : 0))
const ready = computed(() => inList.value && !preview.loading.value && preview.count.value > 0)
const label = computed(() => (ready.value ? (preview.labels.value[index.value] ?? '') : ''))
const running = computed(() => preview.scan.value.status === 'running')
const issues = computed(() => preview.issueCount.value)

watch(open, (now) => {
  if (now) void preview.refreshLists()
})

function showAll(): void {
  const state = preview.scan.value
  const result = state.status === 'done' || state.status === 'running' ? state.result : null
  if (result) preview.showRows(result.issues)
}
</script>

<template>
  <div
    class="flex min-w-0 items-center gap-1 rounded-[10px] bg-sand p-1"
    role="group"
    aria-label="Preview row"
    data-testid="row-navigator"
  >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Previous row"
      aria-keyshortcuts="Alt+ArrowLeft"
      :disabled="!ready || index === 0"
      @click="preview.step(-1)"
    >
      <ChevronLeft aria-hidden="true" />
    </Button>
    <Popover v-model:open="open">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="max-w-[9.5rem] min-w-0 truncate rounded-md px-1.5 py-1 text-[13px] hover:bg-surface/70 sm:max-w-[16rem] lg:max-w-[22rem]"
          data-testid="row-caption"
          :title="preview.caption.value"
        >
          <template v-if="ready">
            Row <span class="font-mono">{{ index + 1 }}</span> of
            {{ preview.count.value.toLocaleString('en-US')
            }}<template v-if="label"> · {{ label }}</template>
          </template>
          <template v-else>{{ preview.caption.value }}</template>
          <span class="sr-only">. Choose rows</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" class="w-[min(20rem,92vw)]">
        <RowPicker @done="open = false" />
      </PopoverContent>
    </Popover>
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Next row"
      aria-keyshortcuts="Alt+ArrowRight"
      :disabled="!ready || index >= preview.count.value - 1"
      @click="preview.step(1)"
    >
      <ChevronRight aria-hidden="true" />
    </Button>
    <span v-if="running" class="mx-1 flex" role="status" data-testid="scan-running">
      <LoaderCircle class="size-3.5 animate-spin text-muted-foreground" aria-hidden="true" />
      <span class="sr-only">Checking every row</span>
    </span>
    <button
      v-else-if="issues > 0"
      type="button"
      class="mr-0.5 rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn"
      data-testid="row-issues-badge"
      :aria-label="`${issues} issue${issues === 1 ? '' : 's'} in this list. Show rows`"
      @click="showAll"
    >
      {{ issues > 999 ? '999+' : issues }}
    </button>
  </div>
  <RowIssuesSheet />
</template>
