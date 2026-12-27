<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { TeamKey } from '@certinova/directory-client'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge, type BadgeTone } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { formatDate } from '@/lib/format.ts'
import { formatDayNumber } from '@/lib/signing/days.ts'
import CompromiseKeyDialog from './CompromiseKeyDialog.vue'

/** The team's signing keys. Owners and admins retire them or mark them compromised. */
const props = defineProps<{
  keys: readonly TeamKey[]
  /** This device's key, marked in the list. */
  myKeyId: string | null
  canManage: boolean
  memberName: (userId: string) => string
  retire: (keyId: string) => Promise<void>
  compromise: (keyId: string, fromDay: number) => Promise<void>
}>()

const statusBadge: Record<TeamKey['status'], { tone: BadgeTone; label: string }> = {
  active: { tone: 'good', label: 'Active' },
  retired: { tone: 'neutral', label: 'Retired' },
  compromised: { tone: 'bad', label: 'Compromised' },
}

const retiring = shallowRef<TeamKey | null>(null)
const retireOpen = computed({
  get: () => retiring.value !== null,
  set: (open) => {
    if (!open) retiring.value = null
  },
})
const compromising = shallowRef<TeamKey | null>(null)
const compromiseOpen = ref(false)

function markCompromised(key: TeamKey): void {
  compromising.value = key
  compromiseOpen.value = true
}

const compromiseLabel = (key: TeamKey) =>
  key.status === 'compromised' ? 'Move date earlier' : 'Mark compromised'

async function confirmRetire(): Promise<void> {
  if (retiring.value) await props.retire(retiring.value.keyId)
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="keys-heading">
    <SectionHeading variant="serif"><span id="keys-heading">Team keys</span></SectionHeading>
    <p
      v-if="keys.length === 0"
      class="rounded-xl border border-dashed p-5 text-sm text-muted-foreground"
    >
      No keys yet. Each owner or admin sets up signing on their own device.
    </p>
    <div v-else class="overflow-x-auto rounded-xl border bg-surface">
      <table class="w-full min-w-[640px] border-collapse text-sm" data-testid="team-keys">
        <thead>
          <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th scope="col" class="px-4 py-3 font-semibold">Device</th>
            <th scope="col" class="px-4 py-3 font-semibold">Key ID</th>
            <th scope="col" class="px-4 py-3 font-semibold">Created</th>
            <th scope="col" class="px-4 py-3 font-semibold">Status</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="key in keys" :key="key.keyId" class="border-t border-hairline align-top">
            <td class="px-4 py-3">
              <div class="font-medium">
                {{ key.label }}
                <span v-if="key.keyId === myKeyId" class="text-xs text-muted-foreground">
                  (this device)
                </span>
              </div>
              <div class="text-xs text-muted-foreground">by {{ memberName(key.createdBy) }}</div>
            </td>
            <td class="px-4 py-3 font-mono text-xs">{{ key.keyId }}</td>
            <td class="px-4 py-3">{{ formatDate(new Date(key.createdAt)) }}</td>
            <td class="px-4 py-3">
              <Badge :tone="statusBadge[key.status].tone">{{
                statusBadge[key.status].label
              }}</Badge>
              <div v-if="key.compromisedFrom !== null" class="mt-1 text-xs text-muted-foreground">
                from {{ formatDayNumber(key.compromisedFrom) }}
              </div>
            </td>
            <td class="px-4 py-3">
              <div v-if="canManage" class="flex justify-end gap-1">
                <Button
                  v-if="key.status === 'active'"
                  variant="outline"
                  size="sm"
                  :aria-label="`Retire: ${key.label}`"
                  @click="retiring = key"
                >
                  Retire
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  class="text-bad hover:text-bad"
                  :aria-label="`${compromiseLabel(key)}: ${key.label}`"
                  @click="markCompromised(key)"
                >
                  {{ compromiseLabel(key) }}
                </Button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <ConfirmDialog
    v-model:open="retireOpen"
    title="Retire this key?"
    description="It stops signing new certificates. Certificates it already signed stay valid. The device that holds it must set up a new key to sign again."
    confirm-label="Retire key"
    :confirm="confirmRetire"
  />
  <CompromiseKeyDialog v-model:open="compromiseOpen" :target="compromising" :confirm="compromise" />
</template>
