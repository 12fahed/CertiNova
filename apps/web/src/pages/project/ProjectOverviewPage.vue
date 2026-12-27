<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BatchesSummary from '@/components/project/BatchesSummary.vue'
import DesignsSummary from '@/components/project/DesignsSummary.vue'
import RecipientListsSummary from '@/components/project/RecipientListsSummary.vue'
import type { ProjectSummary } from '@/components/project/types.ts'
import { useTeamWorkspace, useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useWorkspaceDialogs } from '@/composables/useWorkspaceDialogs.ts'
import { useListProblems } from '@/composables/recipients/useListProblems.ts'
import { useSession } from '@/database/session.ts'

const props = defineProps<{ project: ProjectSummary }>()
const capabilities = useCapabilities()
const dialogs = useWorkspaceDialogs()
const route = useRoute()
const router = useRouter()
const team = useTeamWorkspace()
const access = useWorkspaceAccess()

// In a team, a design someone else has open shows "<name> is editing".
const designs = computed(() =>
  props.project.designs.map((design) => {
    const holder = team?.locks.value.get(design.id)
    return holder && holder !== team?.userId.value
      ? { ...design, lockedBy: team!.memberName(holder) }
      : design
  }),
)

function newDesign(): void {
  dialogs.open({ kind: 'new-design', projectId: props.project.id })
}

function newList(): void {
  dialogs.open({ kind: 'new-list', projectId: props.project.id })
}

const item = (named: { id: string; name: string }) => ({ id: named.id, name: named.name })
const session = useSession()
const problems = useListProblems(
  session.db.data,
  () => props.project.id,
  () => props.project.lists.map((l) => ({ id: l.id, rowCount: l.rows, photoCount: l.photos })),
)

// `/projects/:id/design` (or `/recipients`) with nothing yet lands here with ?new=design (or list).
onMounted(() => {
  const wanted = route.query['new']
  if (wanted !== 'design' && wanted !== 'list') return
  // Viewers land on the overview without a dialog.
  if (access.value.canEdit) {
    if (wanted === 'design') newDesign()
    else newList()
  }
  void router.replace({ query: { ...route.query, new: undefined } })
})

function download(batchId: string): void {
  void router.push({ path: `/projects/${props.project.id}/issue`, query: { batch: batchId } })
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-wrap items-start gap-6">
      <DesignsSummary
        class="flex-[2_1_520px]"
        :designs="designs"
        :project-id="project.id"
        @new-design="newDesign"
        @rename="(d) => dialogs.open({ kind: 'rename-design', item: item(d) })"
        @delete="(d) => dialogs.open({ kind: 'delete-design', item: item(d) })"
      />
      <RecipientListsSummary
        class="flex-[1_1_300px]"
        :lists="project.lists"
        :project-id="project.id"
        :problems="problems"
        @new-list="newList"
        @rename="(l) => dialogs.open({ kind: 'rename-list', item: item(l) })"
        @delete="(l) => dialogs.open({ kind: 'delete-list', item: item(l) })"
      />
    </div>
    <BatchesSummary
      :batches="project.batches"
      :show-issuer="capabilities.teams && project.storedIn === 'team'"
      @download="download"
    />
  </div>
</template>
