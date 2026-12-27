<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { Batch } from '@certinova/storage'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import DownloadAgainDialog from '@/components/issue/DownloadAgainDialog.vue'
import IssuedBatches from '@/components/issue/IssuedBatches.vue'
import IssueForm from '@/components/issue/IssueForm.vue'
import IssueNotes from '@/components/issue/IssueNotes.vue'
import RunProgress from '@/components/issue/RunProgress.vue'
import RunResult from '@/components/issue/RunResult.vue'
import { Button } from '@/components/ui/button/index.ts'
import { createIssueActions, IssueProblem } from '@/composables/issue/issue-actions.ts'
import { createIssueForm } from '@/composables/issue/issue-form.ts'
import { createIssueSources } from '@/composables/issue/issue-sources.ts'
import { createGenerateRun } from '@/composables/issue/useGenerateRun.ts'
import { useIssuedBatches } from '@/composables/issue/useIssuedBatches.ts'
import { useIssueEnv } from '@/composables/issue/useIssueEnv.ts'
import { useIssuerKey } from '@/composables/issue/useIssuerKey.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useFocusHeading } from '@/composables/useFocusHeading.ts'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'
import { useRenderService } from '@/composables/useRenderService.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { createAppAssetSource, type OutputFormat } from '@/lib/generate/index.ts'
import { clearIssueSelection, issueSelection } from '@/lib/issue/selection.ts'

/** `/projects/:projectId/issue`: pick what to issue, draw it on this device, and past batches. */
const route = useRoute()
const session = useSession()
const capabilities = useCapabilities()
const access = useWorkspaceAccess()
const env = useIssueEnv()
const issuer = useIssuerKey()
const render = useRenderService()
const data = session.db.data
const projectId = String(route.params['projectId'] ?? '')
const query = (name: string) => (typeof route.query[name] === 'string' ? route.query[name] : null)
const listQuery = query('list')

const sources = createIssueSources({
  data,
  projectId,
  designId: query('design'),
  listId: listQuery,
  selection: query('rows') === 'selected' && listQuery ? issueSelection(listQuery) : null,
})
void sources.load()
const form = createIssueForm(sources, issuer, () => capabilities.value.verifiableCertificates, env)
const run = createGenerateRun(env)
const actions = createIssueActions({
  data,
  env,
  run,
  assets: (photos) =>
    createAppAssetSource({
      store: render.assets,
      imageSize: render.imageSize,
      ...(photos && { photos }),
    }),
  onWrite: session.invalidate,
})
const batches = useIssuedBatches(data, () => projectId)

useFocusHeading(() => ({ title: 'Issue a batch' }))

const starting = ref(false)
const busy = computed(() => starting.value || run.running.value)
const problem = ref<string | null>(null)
const progress = run.progress
const activeId = computed(() => (run.running.value ? (run.info.value?.batchId ?? null) : null))

useLeaveGuard({
  running: () => run.running.value,
  detail: () => {
    const p = progress.value
    return p
      ? `${p.done.toLocaleString('en-US')} of ${p.total.toLocaleString('en-US')} certificates are drawn.`
      : undefined
  },
  onCancelBatch: () => actions.cancel(),
})

async function attempt(work: () => Promise<void>, report: (message: string | null) => void) {
  report(null)
  starting.value = true
  try {
    await work()
  } catch (error) {
    report(error instanceof IssueProblem ? error.message : errorMessage(error))
  } finally {
    starting.value = false
  }
}

const setProblem = (message: string | null) => (problem.value = message)

function issue(): void {
  const request = form.request()
  if (!request) return
  void attempt(async () => {
    await actions.issue(request)
    if (run.end.value?.result.status === 'done') clearIssueSelection(request.listId)
  }, setProblem)
}

function testExport(): void {
  const request = form.request()
  if (request) void attempt(() => actions.testExport(request), setProblem)
}

function saveAgain(): void {
  const output = run.end.value?.output
  if (output?.kind === 'memory') env.download(output.blob, output.name)
}

function resultCsv(): void {
  const result = run.end.value?.result
  if (result) actions.resultCsv(result, sources.projectTitle.value)
}

// Focus the outcome, so it is read out and the next step is one Tab away.
watch(
  () => run.phase.value,
  async (phase) => {
    if (phase !== 'finished') return
    await nextTick()
    document.getElementById('run-end-title')?.focus()
  },
)

// Download again
const listProblem = ref<string | null>(null)
const againBatch = shallowRef<Batch | null>(null)
const againOpen = computed({
  get: () => againBatch.value !== null,
  set: (open) => {
    if (!open) againBatch.value = null
  },
})

function openAgain(batch: Batch): void {
  listProblem.value = null
  againBatch.value = batch
}

function downloadAgain(format: OutputFormat): void {
  const batch = againBatch.value
  if (!batch) return
  void attempt(
    async () => {
      const started = actions.downloadAgain(batch, format, sources.projectTitle.value)
      againBatch.value = null
      await started
    },
    (message) => (listProblem.value = message),
  )
}

// The project page's "Download again" lands here with ?batch=<id>.
let wantedBatch = query('batch')
watch(
  () => batches.data.value,
  (list) => {
    const found = wantedBatch ? list.find((item) => item.batch.id === wantedBatch) : undefined
    if (!found) return
    wantedBatch = null
    if (found.batch.status === 'issued' && found.batch.purgedAt === null) openAgain(found.batch)
  },
  { immediate: true },
)

// CSV and delete
function batchCsv(batch: Batch): void {
  listProblem.value = null
  actions.batchCsv(batch).catch((error: unknown) => {
    listProblem.value = error instanceof IssueProblem ? error.message : errorMessage(error)
  })
}

const deleting = shallowRef<Batch | null>(null)
const shownDelete = shallowRef<Batch | null>(null)
watch(deleting, (next) => {
  if (next) shownDelete.value = next
})
const deleteOpen = computed({
  get: () => deleting.value !== null,
  set: (open) => {
    if (!open) deleting.value = null
  },
})
const deleteCopy = computed(() =>
  shownDelete.value?.kind === 'verifiable'
    ? 'Its rows and photos are removed from this device, so it cannot be downloaded again. Certificates already sent still verify.'
    : 'Its rows and photos are removed from this device, so it cannot be downloaded again. Files you already saved stay where they are.',
)
async function confirmDelete(): Promise<void> {
  if (deleting.value) await actions.deleteBatch(deleting.value)
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-[1120px] flex-col gap-8 px-4 py-8 md:px-6">
    <p
      v-if="sources.status.value === 'loading'"
      class="text-sm text-muted-foreground"
      role="status"
    >
      Opening the project…
    </p>
    <div
      v-else-if="sources.status.value === 'error'"
      class="flex flex-col items-center gap-3 p-8 text-center"
    >
      <p class="text-sm text-bad" role="alert">{{ sources.error.value }}</p>
      <Button as-child variant="outline">
        <RouterLink :to="`/projects/${projectId}`">Back to project</RouterLink>
      </Button>
    </div>
    <template v-else>
      <div class="flex flex-wrap items-start gap-6">
        <IssueForm
          :project-id="projectId"
          :sources="sources"
          :form="form"
          :issuer="issuer"
          :sign-in="capabilities.signIn"
          :busy="busy"
          :problem="problem"
          :issue-blocked="access.issueReason"
          @issue="issue"
          @test="testExport"
        />
        <div class="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <RunProgress
            v-if="run.phase.value === 'running' && progress && run.info.value"
            :progress="progress"
            :purpose="run.info.value.purpose"
            :recent="run.recent.value"
            :paused="run.paused.value"
            @pause="run.pause()"
            @resume="run.resume()"
            @cancel="actions.cancel()"
          />
          <RunResult
            v-else-if="run.phase.value === 'finished' && run.end.value && run.info.value"
            :end="run.end.value"
            :purpose="run.info.value.purpose"
            @save="saveAgain"
            @csv="resultCsv"
            @dismiss="run.dismiss()"
          />
          <IssueNotes :verifiable="form.verifiable.value" />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <p v-if="listProblem" class="text-sm text-bad" role="alert">{{ listProblem }}</p>
        <IssuedBatches
          :batches="batches.data.value"
          :busy="busy"
          :active-id="activeId"
          :can-delete="access.canIssue"
          @download="openAgain"
          @csv="batchCsv"
          @delete="(batch) => (deleting = batch)"
        />
      </div>
    </template>
  </div>

  <DownloadAgainDialog
    v-model:open="againOpen"
    :verifiable="againBatch?.kind === 'verifiable'"
    @confirm="downloadAgain"
  />
  <ConfirmDialog
    v-model:open="deleteOpen"
    title="Delete this batch?"
    :description="deleteCopy"
    confirm-label="Delete batch"
    :confirm="confirmDelete"
  />
</template>
