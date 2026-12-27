<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, Info, TriangleAlert } from '@lucide/vue'
import type { Readiness } from '@/lib/issue/readiness.ts'
import { plural } from '@/lib/format.ts'
import { cn } from '@/lib/utils.ts'

/** The readiness line: what blocks, and that the ready rows can go now. */
const props = defineProps<{
  readiness: Readiness
  /** Where the rows are fixed: the recipient list. */
  fixTo: string
  /** Rows picked on the recipients screen, when issuing a selection. */
  selected?: number | null
}>()
const emit = defineEmits<{ clearSelection: [] }>()

const tone = computed(() => {
  switch (props.readiness.tone) {
    case 'ready':
      return { icon: CircleCheck, class: 'bg-good-soft text-good' }
    case 'empty':
      return { icon: Info, class: 'bg-info-soft text-info' }
    case 'blocked':
      return { icon: TriangleAlert, class: 'bg-bad-soft text-bad' }
    default:
      return { icon: TriangleAlert, class: 'bg-warn-soft text-warn' }
  }
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <p
      v-if="selected != null"
      class="flex flex-wrap items-center gap-x-2 rounded-[10px] bg-sand px-3.5 py-2.5 text-sm"
    >
      <span>Issuing the {{ plural(selected, 'row') }} you picked.</span>
      <button
        type="button"
        class="font-semibold text-brand-ink underline-offset-4 hover:underline"
        @click="emit('clearSelection')"
      >
        Issue the whole list
      </button>
    </p>
    <p
      :class="cn('flex gap-2.5 rounded-[10px] px-3.5 py-3 text-sm leading-relaxed', tone.class)"
      data-testid="readiness"
    >
      <component :is="tone.icon" class="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
      <span>
        <template v-if="readiness.problem">{{ `${readiness.problem} ` }}</template>
        <template v-if="readiness.action">{{ readiness.action }}</template>
        <template v-if="readiness.fix">
          {{ ' '
          }}<RouterLink
            :to="fixTo"
            class="font-semibold text-current underline underline-offset-2"
            >{{ readiness.fix }}</RouterLink
          >.
        </template>
      </span>
    </p>
    <p v-if="readiness.duplicates" class="px-1 text-[13px] text-muted-foreground">
      {{ readiness.duplicates }}
    </p>
  </div>
</template>
