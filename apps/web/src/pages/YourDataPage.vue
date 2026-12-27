<script setup lang="ts">
import BackupSection from '@/components/data/BackupSection.vue'
import DeleteWorkspaceSection from '@/components/data/DeleteWorkspaceSection.vue'
import RetentionSection from '@/components/data/RetentionSection.vue'
import StorageOverview from '@/components/data/StorageOverview.vue'
import UsageSection from '@/components/data/UsageSection.vue'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useSession } from '@/database/session.ts'

const capabilities = useCapabilities()
const session = useSession()
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-8">
    <header class="flex flex-col gap-2">
      <h1 class="text-[34px] leading-tight font-normal">Your data</h1>
      <p class="text-muted-foreground">
        Your personal workspace lives on this device{{
          capabilities.platform === 'web' ? ', in this browser' : ''
        }}. We never see your designs, recipients or certificates.
      </p>
    </header>
    <StorageOverview />
    <p
      v-if="session.kind.value === 'team'"
      class="rounded-xl border bg-info-soft p-4 text-sm text-info"
      data-testid="team-data-note"
    >
      “{{ session.workspace.value?.name }}” is a team workspace, kept on the CertiNova server.
      Backups, the retention rule and deleting apply to workspaces on this device: switch to one to
      use them. Team owners manage the team on the Members page.
    </p>
    <template v-else>
      <BackupSection />
      <RetentionSection />
    </template>
    <UsageSection />
    <DeleteWorkspaceSection v-if="session.kind.value !== 'team'" />
  </div>
</template>
