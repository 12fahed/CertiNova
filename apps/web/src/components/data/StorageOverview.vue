<script setup lang="ts">
import { computed } from 'vue'
import { HardDrive, ShieldCheck } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useQuery } from '@/database/query.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { formatBytes } from '@/lib/format.ts'
import DataSection from './DataSection.vue'

const session = useSession()
const summary = useQuery(
  () => 'summary',
  () => session.db.local.stats.summary(),
  null,
)
const estimate = useQuery(
  () => 'estimate',
  () => session.db.storageEstimate(),
  null,
)

const rows = computed(() =>
  (summary.data.value?.workspaces ?? []).map((w) => ({
    id: w.workspaceId,
    name: w.name,
    current: w.workspaceId === session.workspaceId.value,
    projects: w.counts.projects,
    designs: w.counts.designs,
    recipients: w.counts.recipientRows,
    photos: w.counts.recipientPhotos,
    photoSize: formatBytes(w.photoBytes),
    batches: w.counts.batches,
    size: formatBytes(w.assetBytes + w.photoBytes + w.dataBytes),
  })),
)

const persisting = computed(() => session.persisted.value)
let asking = false
async function keepData(): Promise<void> {
  if (asking) return
  asking = true
  try {
    await session.requestPersistence()
  } finally {
    asking = false
  }
}
</script>

<template>
  <DataSection title="Storage on this device">
    <template #icon><HardDrive class="size-5 text-ink-soft" aria-hidden="true" /></template>
    <p v-if="summary.error.value" class="text-sm text-bad" role="alert">
      {{ errorMessage(summary.error.value) }}
    </p>
    <!-- Focusable, so keyboards can scroll the table on narrow screens. -->
    <div
      v-else
      class="overflow-x-auto rounded-sm"
      tabindex="0"
      role="group"
      aria-label="Storage by workspace"
    >
      <table class="w-full min-w-[600px] text-sm">
        <thead>
          <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th scope="col" class="py-2 pr-4 font-semibold">Workspace</th>
            <th scope="col" class="py-2 pr-4 font-semibold">Projects</th>
            <th scope="col" class="py-2 pr-4 font-semibold">Designs</th>
            <th scope="col" class="py-2 pr-4 font-semibold">Recipients</th>
            <th scope="col" class="py-2 pr-4 font-semibold">Photos</th>
            <th scope="col" class="py-2 pr-4 font-semibold">Batches</th>
            <th scope="col" class="py-2 font-semibold">Size</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id" class="border-t border-hairline">
            <th scope="row" class="py-2.5 pr-4 text-left font-medium">
              {{ row.name }}
              <span v-if="row.current" class="font-normal text-muted-foreground">(open)</span>
            </th>
            <td class="py-2.5 pr-4 font-mono">{{ row.projects }}</td>
            <td class="py-2.5 pr-4 font-mono">{{ row.designs }}</td>
            <td class="py-2.5 pr-4 font-mono">{{ row.recipients }}</td>
            <td class="py-2.5 pr-4">
              <span class="font-mono">{{ row.photos }}</span>
              <span v-if="row.photos > 0" class="text-muted-foreground">
                · {{ row.photoSize }}</span
              >
            </td>
            <td class="py-2.5 pr-4 font-mono">{{ row.batches }}</td>
            <td class="py-2.5">{{ row.size }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="text-sm text-muted-foreground">
      <template v-if="summary.data.value">
        The database uses {{ formatBytes(summary.data.value.databaseBytes) }}.
      </template>
      <template v-if="estimate.data.value">
        This site uses {{ formatBytes(estimate.data.value.usage) }} of the
        {{ formatBytes(estimate.data.value.quota) }} the browser allows.
      </template>
    </p>
    <div class="flex flex-wrap items-center gap-3 rounded-lg bg-sand p-3 text-sm">
      <ShieldCheck
        :class="['size-4 shrink-0', persisting ? 'text-good' : 'text-ink-soft']"
        aria-hidden="true"
      />
      <span v-if="persisting" class="flex-1">
        The browser will keep this data, even when the device is low on space.
      </span>
      <template v-else>
        <span class="flex-1">
          The browser may clear this data when the device is low on space.
        </span>
        <Button variant="outline" size="sm" @click="keepData">Keep data on this device</Button>
      </template>
    </div>
  </DataSection>
</template>
