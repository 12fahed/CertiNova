<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, CircleX, Download, FileSpreadsheet } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import type { RunEnd, RunPurpose } from '@/composables/issue/useGenerateRun.ts'
import { plural } from '@/lib/format.ts'
import { failureLines } from '@/lib/issue/describe.ts'

/** How the run ended: what was made, rows that failed, and the next steps. */
const props = defineProps<{ end: RunEnd; purpose: RunPurpose }>()
const emit = defineEmits<{ save: []; csv: []; dismiss: [] }>()

const MAX_LINES = 50
const result = computed(() => props.end.result)
const ok = computed(
  () => result.value.status === 'done' && !props.end.error && result.value.issued > 0,
)
const failures = computed(() => failureLines(result.value.rows))

const title = computed(() => {
  const status = result.value.status
  if (status === 'cancelled') return props.purpose === 'issue' ? 'Batch cancelled' : 'Stopped'
  if (!ok.value) return props.purpose === 'test' ? 'The test export failed' : 'The batch failed'
  if (props.purpose === 'test') return 'Test export ready'
  if (props.purpose === 'again') return 'Batch drawn again'
  return `${plural(result.value.issued, 'certificate')} issued`
})

const body = computed(() => {
  const status = result.value.status
  if (status === 'cancelled') {
    return props.purpose === 'issue' ? 'Nothing was issued or counted.' : 'The file was not saved.'
  }
  if (props.end.error) return props.end.error
  if (status === 'failed') return result.value.error?.message ?? 'Something went wrong.'
  if (result.value.issued === 0) return 'No certificate could be drawn.'
  if (props.purpose === 'test') {
    return `${plural(result.value.issued, 'sample certificate')}. They carry a SAMPLE record and are not counted.`
  }
  return null
})

const fileLine = computed(() => {
  const output = props.end.output
  if (!ok.value || !output) return null
  if (output.kind === 'folder') {
    const saved = `Saved ${plural(output.files, 'file')} in ${output.name}.`
    return output.renamed === 0
      ? saved
      : `${saved} ${plural(output.renamed, 'file')} got a number added, because a file with that name was already there.`
  }
  return output.kind === 'file' ? `Saved as ${output.name}.` : `Downloaded ${output.name}.`
})
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-2xl border bg-surface p-6"
    aria-labelledby="run-end-title"
    data-testid="run-result"
  >
    <div class="flex items-start gap-3">
      <CircleCheck v-if="ok" class="mt-1 size-5 shrink-0 text-good" aria-hidden="true" />
      <CircleX v-else class="mt-1 size-5 shrink-0 text-bad" aria-hidden="true" />
      <div class="flex flex-col gap-1">
        <h2 id="run-end-title" class="text-[22px] font-medium" tabindex="-1">{{ title }}</h2>
        <p v-if="body" class="text-sm text-ink-soft">{{ body }}</p>
        <p v-if="fileLine" class="text-sm text-ink-soft">{{ fileLine }}</p>
      </div>
    </div>

    <div v-if="failures.length" class="flex flex-col gap-2">
      <h3 class="font-sans text-sm font-semibold">
        {{ plural(failures.length, 'row') }} {{ failures.length === 1 ? 'was' : 'were' }} not drawn
      </h3>
      <ul class="max-h-56 overflow-y-auto rounded-lg border border-hairline text-sm">
        <li
          v-for="line in failures.slice(0, MAX_LINES)"
          :key="line.number"
          class="flex flex-wrap gap-x-2 border-b border-hairline px-3 py-2 last:border-b-0"
        >
          <span class="font-mono text-muted-foreground">Row {{ line.number }}</span>
          <span v-if="line.name" class="font-medium">{{ line.name }}</span>
          <span class="text-bad">{{ line.reason }}</span>
        </li>
        <li v-if="failures.length > MAX_LINES" class="px-3 py-2 text-muted-foreground">
          And {{ plural(failures.length - MAX_LINES, 'more row') }}.
        </li>
      </ul>
      <p v-if="purpose === 'issue'" class="text-[13px] text-muted-foreground">
        Fix these rows in the list, then issue them as a new batch.
      </p>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button v-if="ok && end.output?.kind === 'memory'" variant="outline" @click="emit('save')">
        <Download aria-hidden="true" />
        Save the file again
      </Button>
      <Button v-if="ok && purpose !== 'test'" variant="outline" @click="emit('csv')">
        <FileSpreadsheet aria-hidden="true" />
        Recipients CSV
      </Button>
      <Button @click="emit('dismiss')">Done</Button>
    </div>
  </section>
</template>
