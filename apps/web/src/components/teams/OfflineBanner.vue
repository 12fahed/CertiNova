<script setup lang="ts">
import { computed } from 'vue'
import { WifiOff } from '@lucide/vue'
import { useTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'

/** Across the top while a team is open and the server cannot be reached. */
const team = useTeamWorkspace()
const offline = computed(() => team?.offline.value ?? false)
</script>

<template>
  <div role="status" aria-live="polite">
    <p
      v-if="offline"
      class="flex items-center gap-2.5 border-b border-hairline bg-warn-soft px-4 py-2 text-sm text-warn"
      data-testid="offline-banner"
    >
      <WifiOff class="size-4 shrink-0" aria-hidden="true" />
      <span>
        You’re offline. This team is read-only until the connection is back. Personal workspaces
        still work.
      </span>
    </p>
  </div>
</template>
