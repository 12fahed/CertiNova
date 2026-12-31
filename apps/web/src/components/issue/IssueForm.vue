<script setup lang="ts">
import { computed } from 'vue'
import { Info, TriangleAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import type { IssueForm } from '@/composables/issue/issue-form.ts'
import type { IssueSources } from '@/composables/issue/issue-sources.ts'
import type { IssuerKey } from '@/composables/issue/useIssuerKey.ts'
import { isoDay, plural } from '@/lib/format.ts'
import { readiness } from '@/lib/issue/readiness.ts'
import type { VerifiableBlock } from '@/lib/signing/gate.ts'
import FileNameField from './FileNameField.vue'
import FormatPicker from './FormatPicker.vue'
import ReadinessNotice from './ReadinessNotice.vue'
import SigningOptions from './SigningOptions.vue'
import SourcePicker from './SourcePicker.vue'

/** "What to issue": design and list, readiness, options, and the Issue and Test export buttons. */
const props = defineProps<{
  projectId: string
  sources: IssueSources
  form: IssueForm
  issuer: IssuerKey | null
  /** Why certificates will be plain; null when they are verifiable. */
  block: VerifiableBlock | null
  /** A run is on, or about to start. */
  busy: boolean
  /** Why the last action did not start. */
  problem: string | null
  /** The problem goes away with the verify page image off: offer that. */
  offerWithoutImage?: boolean
  /** Why this person cannot issue here (team editors and viewers). Null: they can. */
  issueBlocked?: string | null
}>()
const emit = defineEmits<{ issue: []; test: []; withoutImage: []; copyToTeam: [] }>()

// The objects live as long as the page, so their refs can be used directly.
const { designs, lists, designId, listId, rows, labelOf, loadingRows, selection } = props.sources
const {
  format,
  pngScale,
  folder,
  fileNamePattern,
  endsOn,
  endDate,
  showImage,
  hideNames,
  fontsShared,
  needsFontTick,
  verifiable,
  extension,
  example,
  unknown,
  endDateError,
  memoryNotice,
  urlIssues,
  issueRows,
} = props.form

const ready = computed(() => issueRows.value.length)
const state = computed(() =>
  rows.value ? readiness(rows.value.summary, labelOf.value, ready.value) : null,
)
const fixTo = computed(() =>
  listId.value ? `/projects/${props.projectId}/recipients/${listId.value}` : '',
)
const field = computed(
  () => props.sources.design.value?.document.fields.find((f) => f.role !== 'name')?.key ?? null,
)
const longLinks = computed(() => urlIssues.value.filter((i) => i.status === 'warn').length)
const tooLong = computed(() => urlIssues.value.filter((i) => i.status === 'block').length)
const canRun = computed(
  () =>
    !props.busy && ready.value > 0 && !endDateError.value && props.sources.design.value !== null,
)
const canIssue = computed(() => canRun.value && !props.issueBlocked)
const issueLabel = computed(() => `Issue ${plural(ready.value, 'certificate')}`)
</script>

<template>
  <section
    class="flex min-w-0 flex-[1_1_420px] flex-col gap-5 rounded-2xl border bg-surface p-6"
    aria-labelledby="issue-what"
  >
    <h2 id="issue-what" class="text-[28px] leading-tight font-normal">What to issue</h2>

    <SourcePicker
      v-model:design-id="designId"
      v-model:list-id="listId"
      :designs="designs"
      :lists="lists"
      :disabled="busy"
    />

    <p
      v-if="designs.length === 0"
      class="rounded-[10px] bg-info-soft px-3.5 py-3 text-sm text-info"
    >
      Make a design first.
      <RouterLink :to="`/projects/${projectId}/design`" class="font-semibold underline">
        Open the studio
      </RouterLink>
    </p>
    <p
      v-else-if="lists.length === 0"
      class="rounded-[10px] bg-info-soft px-3.5 py-3 text-sm text-info"
    >
      Add a recipient list first.
      <RouterLink :to="`/projects/${projectId}/recipients`" class="font-semibold underline">
        Add recipients
      </RouterLink>
    </p>
    <p v-else-if="loadingRows || !state" class="text-sm text-muted-foreground" role="status">
      Checking the rows…
    </p>
    <ReadinessNotice
      v-else
      :readiness="state"
      :fix-to="fixTo"
      :selected="selection && rows ? rows.considered : null"
      @clear-selection="sources.clearSelection()"
    />

    <FormatPicker
      v-model:format="format"
      v-model:scale="pngScale"
      v-model:folder="folder"
      :disabled="busy"
    />

    <FileNameField
      v-model="fileNamePattern"
      :example="example"
      :unknown="unknown"
      :extension="extension"
      :field="field"
      :disabled="busy"
    />

    <SigningOptions
      v-model:ends-on="endsOn"
      v-model:end-date="endDate"
      v-model:show-image="showImage"
      v-model:hide-names="hideNames"
      v-model:fonts-shared="fontsShared"
      :signed-by="verifiable && issuer ? issuer.signedBy : null"
      :block="verifiable ? null : block"
      :needs-font-tick="needsFontTick"
      :end-date-error="endDateError"
      :min="isoDay()"
      :disabled="busy"
      @copy-to-team="emit('copyToTeam')"
    />

    <p
      v-if="tooLong > 0"
      class="flex gap-2.5 rounded-[10px] bg-bad-soft px-3.5 py-3 text-sm text-bad"
    >
      <TriangleAlert class="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
      {{ plural(tooLong, 'row') }} {{ tooLong === 1 ? 'has' : 'have' }} a verify link too long for a
      QR code, so {{ tooLong === 1 ? 'it is' : 'they are' }} left out. Shorten their values to issue
      them.
    </p>
    <p
      v-if="longLinks > 0"
      class="flex gap-2.5 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm text-warn"
    >
      <TriangleAlert class="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
      {{ plural(longLinks, 'row') }} {{ longLinks === 1 ? 'has' : 'have' }} a long verify link, so
      {{ longLinks === 1 ? 'its' : 'their' }} QR code is dense. Print it at 2 cm or larger.
    </p>
    <p
      v-if="memoryNotice"
      class="flex gap-2.5 rounded-[10px] bg-info-soft px-3.5 py-3 text-sm text-info"
    >
      <Info class="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
      This browser builds the file in memory, which can run out for batches this large. Chrome, Edge
      or the desktop app save it straight to disk.
    </p>

    <div v-if="problem" class="flex flex-col items-start gap-2">
      <p class="text-sm text-bad" role="alert">{{ problem }}</p>
      <Button
        v-if="offerWithoutImage && verifiable && showImage"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="emit('withoutImage')"
      >
        Issue without the image
      </Button>
    </div>
    <p
      v-if="issueBlocked"
      class="flex gap-2.5 rounded-[10px] bg-info-soft px-3.5 py-3 text-sm text-info"
      data-testid="issue-blocked"
    >
      <Info class="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
      {{ issueBlocked }}
    </p>

    <div class="flex flex-wrap items-center gap-3 pt-1">
      <Button
        variant="issue"
        class="h-12 px-5.5 text-base"
        :disabled="!canIssue"
        @click="emit('issue')"
      >
        {{ issueLabel }}
      </Button>
      <Button
        variant="outline"
        class="h-12 px-4.5 text-[15px]"
        :disabled="!canRun"
        @click="emit('test')"
      >
        Test export
      </Button>
    </div>
  </section>
</template>
