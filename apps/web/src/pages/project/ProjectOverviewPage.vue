<script setup lang="ts">
import BatchesSummary from '@/components/project/BatchesSummary.vue'
import DesignsSummary from '@/components/project/DesignsSummary.vue'
import RecipientListsSummary from '@/components/project/RecipientListsSummary.vue'
import type { ProjectSummary } from '@/components/project/types.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'

defineProps<{ project: ProjectSummary }>()
const capabilities = useCapabilities()

// New designs arrive with the design studio, downloads with issuing.
function newDesign(): void {}
function download(_batchId: string): void {}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-wrap items-start gap-6">
      <DesignsSummary
        class="flex-[2_1_520px]"
        :designs="project.designs"
        :project-id="project.id"
        @new-design="newDesign"
      />
      <RecipientListsSummary
        class="flex-[1_1_300px]"
        :lists="project.lists"
        :project-id="project.id"
      />
    </div>
    <BatchesSummary
      :batches="project.batches"
      :show-issuer="capabilities.teams && project.storedIn === 'team'"
      @download="download"
    />
  </div>
</template>
