<script setup lang="ts">
import AppToast from '@/components/common/AppToast.vue'
import UnsupportedBrowser from '@/components/common/UnsupportedBrowser.vue'
import DatabaseGate from '@/components/database/DatabaseGate.vue'
import LeaveConfirmDialog from '@/components/layout/LeaveConfirmDialog.vue'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import UpdateNotice from '@/components/updates/UpdateNotice.vue'
import UsageNotice from '@/components/usage/UsageNotice.vue'
import WorkspaceDialogs from '@/components/workspace/WorkspaceDialogs.vue'
import { useSupportGate } from '@/composables/useSupportGate.ts'

const { reasons } = useSupportGate()

// Focus moves into the content, and the URL keeps its own fragment (invite links carry one).
function skipToContent(): void {
  document.getElementById('main')?.focus()
}
</script>

<template>
  <UnsupportedBrowser v-if="reasons.length > 0" :reasons="reasons" />
  <TooltipProvider v-else :delay-duration="300">
    <a
      href="#main"
      class="sr-only z-50 rounded-lg bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      @click.prevent="skipToContent"
    >
      Skip to content
    </a>
    <DatabaseGate>
      <RouterView />
      <WorkspaceDialogs />
      <UsageNotice />
      <UpdateNotice />
    </DatabaseGate>
    <LeaveConfirmDialog />
    <AppToast />
  </TooltipProvider>
</template>
