<script setup lang="ts">
import { computed } from 'vue'
import { Pause, Play } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import type { RunPurpose } from '@/composables/issue/useGenerateRun.ts'
import type { GenerateProgress } from '@/lib/generate/index.ts'
import { statusText, throughputText } from '@/lib/issue/describe.ts'

/** The running batch: count, bar, threads, rate and time left, with Pause and Cancel. */
const props = defineProps<{
  progress: GenerateProgress
  purpose: RunPurpose
  recent: readonly string[]
  paused: boolean
}>()
const emit = defineEmits<{ pause: []; resume: []; cancel: [] }>()

const title = computed(() => {
  switch (props.purpose) {
    case 'test':
      return 'Drawing a test export'
    case 'again':
      return 'Drawing the batch again'
    default:
      return 'Drawing certificates'
  }
})
const percent = computed(() =>
  props.progress.total === 0 ? 0 : Math.round((props.progress.done / props.progress.total) * 100),
)
const counts = computed(
  () =>
    `${props.progress.done.toLocaleString('en-US')} / ${props.progress.total.toLocaleString('en-US')}`,
)
const right = computed(() => (props.paused ? 'Paused' : statusText(props.progress)))
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-2xl border bg-surface p-6"
    aria-labelledby="run-title"
    data-testid="run-progress"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2 id="run-title" class="text-[22px] font-medium">{{ title }}</h2>
      <span class="font-mono text-sm text-ink-soft">{{ counts }}</span>
    </div>
    <div
      role="progressbar"
      :aria-valuenow="progress.done"
      aria-valuemin="0"
      :aria-valuemax="progress.total"
      :aria-valuetext="`${counts} certificates`"
      aria-labelledby="run-title"
      class="h-2.5 overflow-hidden rounded-full bg-sand"
    >
      <div
        class="h-full rounded-full bg-brand transition-[width]"
        :style="{ width: `${percent}%` }"
      />
    </div>
    <p
      class="flex flex-wrap justify-between gap-x-4 text-[13px] text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      <span>{{ throughputText(progress) }}</span>
      <span>{{ right }}</span>
    </p>
    <div v-if="recent.length" class="grid grid-cols-4 gap-2" aria-hidden="true">
      <div
        v-for="(name, i) in recent"
        :key="`${i}-${name}`"
        class="grid aspect-[1.414] place-items-center overflow-hidden border border-[#C9B79C] bg-[#FDFBF6] px-1 text-center font-serif text-xs text-[#141413] italic"
      >
        <span class="line-clamp-2">{{ name }}</span>
      </div>
    </div>
    <div class="flex gap-2">
      <Button v-if="!paused" variant="outline" @click="emit('pause')">
        <Pause aria-hidden="true" />
        Pause
      </Button>
      <Button v-else variant="outline" @click="emit('resume')">
        <Play aria-hidden="true" />
        Resume
      </Button>
      <Button variant="ghost" class="text-bad hover:text-bad" @click="emit('cancel')"
        >Cancel</Button
      >
    </div>
  </section>
</template>
