<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BatchesSummary from '@/components/project/BatchesSummary.vue'
import DesignsSummary from '@/components/project/DesignsSummary.vue'
import RecipientListsSummary from '@/components/project/RecipientListsSummary.vue'
import type { DesignSummary, ProjectSummary } from '@/components/project/types.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useWorkspaceDialogs } from '@/composables/useWorkspaceDialogs.ts'

const props = defineProps<{ project: ProjectSummary }>()
const capabilities = useCapabilities()
const dialogs = useWorkspaceDialogs()
const route = useRoute()
const router = useRouter()

function newDesign(): void {
  dialogs.open({ kind: 'new-design', projectId: props.project.id })
}

const item = (design: DesignSummary) => ({ id: design.id, name: design.name })

// `/projects/:id/design` with no designs lands here with ?new=design.
onMounted(() => {
  if (route.query['new'] !== 'design') return
  newDesign()
  void router.replace({ query: { ...route.query, new: undefined } })
})

// Downloads arrive with issuing.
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
        @rename="(d) => dialogs.open({ kind: 'rename-design', item: item(d) })"
        @delete="(d) => dialogs.open({ kind: 'delete-design', item: item(d) })"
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
