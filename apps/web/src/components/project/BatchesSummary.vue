<script setup lang="ts">
import SectionHeading from '@/components/common/SectionHeading.vue'
import type { BatchStatus } from '@certinova/storage'
import { Badge, type BadgeTone } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { formatDate } from '@/lib/format.ts'
import type { BatchSummary } from './types.ts'

defineProps<{
  batches: BatchSummary[]
  /** Team workspaces show who issued each batch. */
  showIssuer?: boolean
}>()

const emit = defineEmits<{ download: [batchId: string] }>()

const statusBadge: Record<BatchStatus, { tone: BadgeTone; label: string }> = {
  issued: { tone: 'good', label: 'Issued' },
  issuing: { tone: 'info', label: 'Issuing' },
  draft: { tone: 'neutral', label: 'Draft' },
  failed: { tone: 'bad', label: 'Failed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="batches-heading">
    <SectionHeading variant="serif"
      ><span id="batches-heading">Issued batches</span></SectionHeading
    >
    <p
      v-if="batches.length === 0"
      class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"
    >
      Nothing issued yet. Batches you issue show here.
    </p>
    <div v-else class="overflow-x-auto rounded-xl border bg-surface">
      <table class="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th scope="col" class="px-4 py-3 font-semibold">Batch</th>
            <th scope="col" class="px-4 py-3 font-semibold">Design</th>
            <th scope="col" class="px-4 py-3 font-semibold">Certificates</th>
            <th v-if="showIssuer" scope="col" class="px-4 py-3 font-semibold">Issued by</th>
            <th scope="col" class="px-4 py-3 font-semibold">Status</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="batch in batches" :key="batch.id" class="border-t border-hairline">
            <td class="px-4 py-3.5">
              <div class="font-medium">{{ batch.listName }}</div>
              <div class="text-xs text-muted-foreground">{{ formatDate(batch.issuedAt) }}</div>
            </td>
            <td class="px-4 py-3.5 text-ink-soft">
              {{ batch.designName
              }}<template v-if="batch.designVersion"> · v{{ batch.designVersion }}</template>
            </td>
            <td class="px-4 py-3.5 font-mono">{{ batch.count }}</td>
            <td v-if="showIssuer" class="px-4 py-3.5 text-ink-soft">{{ batch.issuedBy ?? '' }}</td>
            <td class="px-4 py-3.5">
              <Badge v-if="batch.revoked > 0" tone="bad">{{ batch.revoked }} revoked</Badge>
              <Badge v-else :tone="statusBadge[batch.status].tone">
                {{ statusBadge[batch.status].label }}
              </Badge>
            </td>
            <td class="px-4 py-3.5 text-right">
              <Button variant="outline" size="sm" @click="emit('download', batch.id)">
                Download again
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
