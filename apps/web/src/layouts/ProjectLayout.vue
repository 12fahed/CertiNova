<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { FileQuestion, House, WifiOff } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppLogo from '@/components/layout/AppLogo.vue'
import AppRail from '@/components/layout/AppRail.vue'
import ProjectHeader from '@/components/project/ProjectHeader.vue'
import StepStrip from '@/components/project/StepStrip.vue'
import OfflineBanner from '@/components/teams/OfflineBanner.vue'
import ReadOnlyNotice from '@/components/teams/ReadOnlyNotice.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useWorkspaceDialogs } from '@/composables/useWorkspaceDialogs.ts'
import { useProjectSummary } from '@/composables/useProjectSummary.ts'
import { formatDay } from '@/lib/format.ts'
import { deriveSteps, type StepId } from '@/lib/project-steps.ts'

const route = useRoute()
const router = useRouter()
const capabilities = useCapabilities()
const projectId = computed(() => String(route.params['projectId'] ?? ''))
const { project, loading, error } = useProjectSummary(projectId)
const access = useWorkspaceAccess()
const unreachable = computed(() => !project.value && (access.value.offline || error.value !== null))
const dialogs = useWorkspaceDialogs()
const canCopy = computed(() => capabilities.value.teams && project.value?.storedIn === 'device')
function copyToTeam(): void {
  if (project.value) {
    dialogs.open({ kind: 'copy-to-team', item: { id: project.value.id, name: project.value.name } })
  }
}

const steps = computed(() =>
  project.value ? deriveSteps(project.value.progress, capabilities.value) : [],
)
const activeStep = computed(() => (route.meta.step ?? null) as StepId | null)

const status = computed(() => {
  if (!project.value) return ''
  const where = project.value.storedIn === 'device' ? 'Saved on this device' : 'Saved to your team'
  return `${where} · edited ${formatDay(project.value.updatedAt)}`
})

const testBlocked = computed(() => {
  const progress = project.value?.progress
  if (!progress) return null
  if (progress.designsReady === 0) return 'Make a design first.'
  if (progress.recipientLists === 0) return 'Add a recipient list first.'
  return null
})

// The Issue step runs it, so the header and the step share one flow.
function testExport(): void {
  if (project.value) {
    void router.push({ path: `/projects/${project.value.id}/issue`, query: { test: '1' } })
  }
}
</script>

<template>
  <div class="min-h-svh md:flex">
    <div
      class="sticky top-0 z-30 flex items-center gap-2 border-b border-hairline bg-sidebar px-3 py-2 md:hidden"
    >
      <RouterLink to="/" aria-label="CertiNova home" class="rounded-lg px-1">
        <AppLogo />
      </RouterLink>
      <Button variant="ghost" size="icon" class="ml-auto" as-child>
        <RouterLink to="/" aria-label="Home"><House aria-hidden="true" /></RouterLink>
      </Button>
    </div>
    <aside
      class="sticky top-0 hidden h-svh w-16 shrink-0 border-r border-hairline bg-sidebar md:block"
      aria-label="Sidebar"
    >
      <AppRail />
    </aside>
    <div class="flex min-w-0 flex-1 flex-col">
      <OfflineBanner />
      <main
        id="main"
        tabindex="-1"
        class="flex min-w-0 flex-1 flex-col gap-6 px-5 pt-6 pb-12 md:px-10 outline-none"
      >
        <template v-if="project">
          <ProjectHeader
            :name="project.name"
            :crumbs="project.crumbs"
            :status="status"
            :issue-to="`/projects/${project.id}/issue`"
            :can-issue="access.canIssue"
            :can-copy="canCopy"
            :test-blocked="testBlocked"
            @test-export="testExport"
            @copy-to-team="copyToTeam"
          />
          <ReadOnlyNotice :message="access.offline ? null : access.readOnlyReason" />
          <StepStrip :steps="steps" :project-id="project.id" :active-id="activeStep" />
          <RouterView :project="project" />
        </template>
        <p v-else-if="loading" class="text-sm text-muted-foreground" role="status">
          Loading project…
        </p>
        <EmptyState
          v-else-if="unreachable"
          :icon="WifiOff"
          title="Can't open this project right now"
          description="CertiNova can't reach your team. Check your connection and try again."
        >
          <Button as-child><RouterLink to="/">Back to projects</RouterLink></Button>
        </EmptyState>
        <EmptyState
          v-else
          :icon="FileQuestion"
          title="Project not found"
          description="It may have been deleted, or it belongs to another workspace."
        >
          <Button as-child><RouterLink to="/">Back to projects</RouterLink></Button>
        </EmptyState>
      </main>
    </div>
  </div>
</template>
