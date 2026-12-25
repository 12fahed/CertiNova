<script setup lang="ts">
import BackupSection from '@/components/data/BackupSection.vue'
import DeleteWorkspaceSection from '@/components/data/DeleteWorkspaceSection.vue'
import RetentionSection from '@/components/data/RetentionSection.vue'
import StorageOverview from '@/components/data/StorageOverview.vue'
import UsageSection from '@/components/data/UsageSection.vue'
import { useCapabilities } from '@/composables/useCapabilities.ts'

const capabilities = useCapabilities()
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
    <BackupSection />
    <RetentionSection />
    <UsageSection />
    <DeleteWorkspaceSection />
  </div>
</template>
