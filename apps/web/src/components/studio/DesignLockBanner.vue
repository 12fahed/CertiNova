<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Lock, TriangleAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import type { StudioLock } from '@/composables/studio/useDesignLock.ts'
import { errorMessage } from '@/lib/errors.ts'
import { OFFLINE_REASON, VIEWER_REASON } from '@/lib/teams/access.ts'

/** Who is editing a team design, and what this person can do about it. */
const props = defineProps<{
  lock: StudioLock
  /** Keeps the unsaved edit as a new design. Resolves with its name. */
  saveCopy: () => Promise<string>
}>()

const { status, holderName, busy, canTakeOver } = props.lock
const copied = shallowRef<string | null>(null)
const failure = shallowRef<string | null>(null)
const name = computed(() => holderName.value || 'A teammate')

async function keepCopy(): Promise<void> {
  failure.value = null
  try {
    copied.value = await props.saveCopy()
  } catch (error) {
    failure.value = errorMessage(error)
  }
}
</script>

<template>
  <div v-if="status !== 'off' && status !== 'held'" data-testid="lock-banner" :data-status="status">
    <p
      v-if="status === 'acquiring'"
      class="border-b border-hairline bg-sand px-4 py-2 text-sm text-ink-soft"
      role="status"
    >
      Checking whether a teammate is editing…
    </p>
    <div
      v-else-if="status === 'other'"
      class="flex flex-wrap items-center gap-3 border-b border-hairline bg-info-soft px-4 py-2 text-sm text-info"
      role="status"
    >
      <Lock class="size-4 shrink-0" aria-hidden="true" />
      <span class="flex-1">
        <strong class="font-semibold">{{ name }} is editing this design.</strong>
        You can look; editing opens here when they’re done.
      </span>
      <Button
        v-if="canTakeOver"
        variant="outline"
        size="sm"
        :disabled="busy"
        @click="lock.takeOver()"
      >
        {{ busy ? 'Taking over…' : 'Take over' }}
      </Button>
    </div>
    <div
      v-else-if="status === 'lost'"
      class="flex flex-col gap-2 border-b border-hairline bg-warn-soft px-4 py-2.5 text-sm text-warn"
      role="alert"
    >
      <p class="flex items-start gap-2">
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span v-if="copied">
          Your edits are saved as “{{ copied }}”. Load the latest to keep working here.
        </span>
        <span v-else>
          <strong class="font-semibold">{{ name }} took over this design.</strong>
          Your latest edits weren’t saved; they’re still on screen. Keep them as a copy, or load the
          latest version.
        </span>
      </p>
      <p v-if="failure" class="text-bad">{{ failure }}</p>
      <div class="flex flex-wrap gap-2">
        <Button v-if="!copied" size="sm" variant="outline" :disabled="busy" @click="keepCopy">
          Keep my edits as a copy
        </Button>
        <Button size="sm" variant="outline" :disabled="busy" @click="lock.regain()">
          {{ copied ? 'Load the latest' : 'Discard mine and load the latest' }}
        </Button>
      </div>
    </div>
    <p
      v-else
      class="flex items-center gap-2 border-b border-hairline bg-info-soft px-4 py-2 text-sm text-info"
      role="status"
    >
      <Lock class="size-4 shrink-0" aria-hidden="true" />
      {{ status === 'viewer' ? VIEWER_REASON : OFFLINE_REASON }}
    </p>
  </div>
</template>
