<script setup lang="ts">
import { computed, useId } from 'vue'
import { CircleCheck } from '@lucide/vue'
import { summaryNotices, type CheckSummary, type LabelOf } from '@/lib/recipients/checks.ts'
import type { ProjectDesign } from '@/lib/recipients/list-model.ts'
import { plural } from '@/lib/format.ts'
import { cn } from '@/lib/utils.ts'

/** P5.6: what blocks issuing and what only warns, against all designs or one. */
const props = defineProps<{
  summary: CheckSummary
  labelOf: LabelOf
  designs: readonly ProjectDesign[]
  /** Photo stats, when a design draws photos. */
  photos?: { stored: number; matched: number } | null
}>()
const target = defineModel<string>('target', { required: true })

const id = useId()
const notices = computed(() => summaryNotices(props.summary, props.labelOf))
const clean = computed(() => props.summary.rows > 0 && notices.value.length === 0)
</script>

<template>
  <section
    class="flex flex-col gap-2.5 rounded-2xl border bg-surface p-4.5 text-sm"
    :aria-labelledby="`${id}-title`"
  >
    <h2 :id="`${id}-title`" class="font-serif text-[19px] font-medium">Checks</h2>
    <label v-if="designs.length > 1" class="flex items-center gap-2 text-[13px]">
      <span class="text-muted-foreground">Check against</span>
      <select
        v-model="target"
        class="h-8 min-w-0 flex-1 rounded-lg border border-input bg-surface px-2 text-[13px]"
      >
        <option value="all">All designs</option>
        <option v-for="design in designs" :key="design.id" :value="design.id">
          {{ design.name }}
        </option>
      </select>
    </label>
    <ul class="flex flex-col gap-2.5" aria-live="polite">
      <li v-for="notice in notices" :key="notice.text" class="flex items-start gap-2.5">
        <span
          :class="
            cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold',
              notice.tone === 'block' ? 'bg-bad-soft text-bad' : 'bg-warn-soft text-warn',
            )
          "
        >
          {{ notice.count.toLocaleString('en-US') }}{{ ' ' }}
        </span>
        <span>{{ notice.text }}</span>
      </li>
      <li v-if="clean" class="flex items-center gap-2 text-good">
        <CircleCheck class="size-4" aria-hidden="true" />
        Every row is ready to issue.
      </li>
      <li v-else-if="summary.rows === 0" class="text-muted-foreground">No rows yet.</li>
    </ul>
    <p v-if="photos" class="text-[13px] text-muted-foreground">
      {{ plural(photos.stored, 'photo') }} added · {{ plural(photos.matched, 'row') }} with a photo
    </p>
    <p class="mt-1 text-[13px] text-muted-foreground">
      Each issued batch keeps its own copy of this list.
    </p>
  </section>
</template>
