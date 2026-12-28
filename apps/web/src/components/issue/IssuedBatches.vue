<script setup lang="ts">
import type { Batch, BatchStatus } from '@certinova/storage'
import { FileSpreadsheet, Trash2 } from '@lucide/vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge, type BadgeTone } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import type { IssuedBatch } from '@/composables/issue/useIssuedBatches.ts'
import { formatDate } from '@/lib/format.ts'
import { revocable } from '@/lib/signing/batch-revocations.ts'

/** P6.5: the project's batches, with download again, recipients CSV and delete. */
const props = withDefaults(
  defineProps<{
    batches: readonly IssuedBatch[]
    /** A run is on: actions wait. */
    busy: boolean
    /** The batch being issued now, so its "issuing" status is live. */
    activeId: string | null
    /** False hides Delete (team members who cannot issue). */
    canDelete?: boolean
    /** Revoked count per team verifiable batch; null while it loads. */
    revoked?: ReadonlyMap<string, number | null>
    /** Owners and admins revoke team verifiable batches. */
    canRevoke?: boolean
  }>(),
  { canDelete: true, revoked: () => new Map(), canRevoke: false },
)
const emit = defineEmits<{
  download: [batch: Batch]
  csv: [batch: Batch]
  delete: [batch: Batch]
  certificates: [batch: Batch]
  revoke: [batch: Batch]
}>()

const tracked = (batch: Batch) => props.revoked.has(batch.id) && revocable(batch)

const statusBadge: Record<BatchStatus, { tone: BadgeTone; label: string }> = {
  issued: { tone: 'good', label: 'Issued' },
  issuing: { tone: 'info', label: 'Issuing' },
  draft: { tone: 'neutral', label: 'Draft' },
  failed: { tone: 'bad', label: 'Failed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
}

function badge(batch: Batch) {
  // A batch left "issuing" by a closed tab never finished.
  if (batch.status === 'issuing' && batch.id !== props.activeId) {
    return { tone: 'warn' as const, label: 'Interrupted' }
  }
  return statusBadge[batch.status]
}

// Row actions name their batch, so each one is told apart out of context.
const batchName = (listName: string, batch: Batch) =>
  `${listName}, ${formatDate(new Date(batch.createdAt))}`

const kindLabel = (batch: Batch) => (batch.kind === 'verifiable' ? 'Verifiable' : 'Plain')

function purgedNote(batch: Batch): string {
  return `The rows were removed on ${formatDate(new Date(batch.purgedAt!))} by the retention rule in Your data, so this batch cannot be downloaded again.`
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="batches-heading">
    <SectionHeading variant="serif"
      ><span id="batches-heading" tabindex="-1">Issued batches</span></SectionHeading
    >
    <p
      v-if="batches.length === 0"
      class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"
    >
      Nothing issued yet. Batches you issue show here.
    </p>
    <div v-else class="overflow-x-auto rounded-xl border bg-surface">
      <table class="w-full min-w-[720px] border-collapse text-sm" data-testid="issued-batches">
        <thead>
          <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th scope="col" class="px-4 py-3 font-semibold">Batch</th>
            <th scope="col" class="px-4 py-3 font-semibold">Design</th>
            <th scope="col" class="px-4 py-3 font-semibold">Kind</th>
            <th scope="col" class="px-4 py-3 font-semibold">Certificates</th>
            <th scope="col" class="px-4 py-3 font-semibold">Status</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="{ batch, listName, designLabel } in batches"
            :key="batch.id"
            class="border-t border-hairline align-top"
          >
            <td class="px-4 py-3.5">
              <div class="font-medium">{{ listName }}</div>
              <div class="text-xs text-muted-foreground">
                {{ formatDate(new Date(batch.createdAt)) }}
              </div>
            </td>
            <td class="px-4 py-3.5 text-ink-soft">{{ designLabel }}</td>
            <td class="px-4 py-3.5 text-ink-soft">{{ kindLabel(batch) }}</td>
            <td class="px-4 py-3.5">
              <div class="font-mono">{{ batch.rowCount.toLocaleString('en-US') }}</div>
              <template v-if="tracked(batch)">
                <Badge
                  v-if="(revoked.get(batch.id) ?? 0) > 0"
                  tone="bad"
                  class="mt-1"
                  data-testid="revoked-count"
                >
                  {{ revoked.get(batch.id)!.toLocaleString('en-US') }} revoked
                </Badge>
                <span
                  v-else-if="revoked.get(batch.id) === null"
                  class="mt-1 block text-xs text-muted-foreground"
                >
                  Checking revocations…
                </span>
              </template>
            </td>
            <td class="px-4 py-3.5">
              <Badge :tone="badge(batch).tone">{{ badge(batch).label }}</Badge>
            </td>
            <td class="px-4 py-3.5">
              <div class="flex items-center justify-end gap-1">
                <Button
                  v-if="batch.status === 'issued'"
                  variant="outline"
                  size="sm"
                  :disabled="busy || batch.purgedAt !== null"
                  :aria-label="`Download again batch of ${batchName(listName, batch)}`"
                  :aria-describedby="batch.purgedAt !== null ? `purged-${batch.id}` : undefined"
                  @click="emit('download', batch)"
                >
                  Download again
                </Button>
                <Button
                  v-if="tracked(batch)"
                  variant="outline"
                  size="sm"
                  :aria-label="`Certificates of ${batchName(listName, batch)}`"
                  @click="emit('certificates', batch)"
                >
                  Certificates
                </Button>
                <Button
                  v-if="tracked(batch) && canRevoke"
                  variant="outline"
                  size="sm"
                  :aria-label="`Revoke batch of ${batchName(listName, batch)}`"
                  @click="emit('revoke', batch)"
                >
                  Revoke…
                </Button>
                <Button
                  v-if="batch.rowCount > 0 && batch.purgedAt === null"
                  variant="ghost"
                  size="icon-sm"
                  :aria-label="`Recipients CSV of ${batchName(listName, batch)}`"
                  title="Recipients CSV"
                  @click="emit('csv', batch)"
                >
                  <FileSpreadsheet aria-hidden="true" />
                </Button>
                <Button
                  v-if="canDelete"
                  variant="ghost"
                  size="icon-sm"
                  class="text-bad hover:text-bad"
                  :disabled="batch.id === activeId"
                  :aria-label="`Delete batch of ${batchName(listName, batch)}`"
                  title="Delete batch"
                  @click="emit('delete', batch)"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
              <p
                v-if="batch.purgedAt !== null"
                :id="`purged-${batch.id}`"
                class="mt-1.5 ml-auto max-w-72 text-right text-xs text-muted-foreground"
              >
                {{ purgedNote(batch) }}
              </p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
