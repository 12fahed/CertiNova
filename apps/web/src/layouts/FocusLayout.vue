<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronLeft, House, MonitorSmartphone } from '@lucide/vue'
import OfflineBanner from '@/components/teams/OfflineBanner.vue'
import { Button } from '@/components/ui/button/index.ts'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { provideFocusHeading } from '@/composables/useFocusHeading.ts'
import { useProjectSummary } from '@/composables/useProjectSummary.ts'
import { stepLabels, stepOrder, type StepId } from '@/lib/project-steps.ts'

/** Focus screens: no sidebar, Home and Back in the header. Pages teleport actions into #focus-actions. */
const route = useRoute()
const projectId = computed(() => String(route.params['projectId'] ?? ''))
const { project } = useProjectSummary(projectId)
const heading = provideFocusHeading()

const step = computed(() => (route.meta.step ?? null) as StepId | null)
const stepText = computed(() =>
  step.value ? `Step ${stepOrder.indexOf(step.value) + 1} of 4 · ${stepLabels[step.value]}` : '',
)
</script>

<template>
  <div class="flex min-h-svh flex-col">
    <header
      class="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-hairline bg-surface px-4 py-2.5"
    >
      <Tooltip>
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon" as-child>
            <RouterLink to="/" aria-label="Home"><House aria-hidden="true" /></RouterLink>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Home</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger as-child>
          <Button variant="ghost" size="icon" as-child>
            <RouterLink :to="`/projects/${projectId}`" aria-label="Back to project">
              <ChevronLeft aria-hidden="true" />
            </RouterLink>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Back to project</TooltipContent>
      </Tooltip>
      <span class="h-6 w-px bg-border" aria-hidden="true" />
      <div class="flex min-w-0 flex-[1_1_220px] flex-col">
        <span class="truncate text-xs text-muted-foreground">{{ project?.name ?? 'Project' }}</span>
        <h1 v-if="heading" class="truncate font-sans text-[15px] font-semibold">
          {{ heading.title }}
          <span v-if="heading.detail" class="font-normal text-muted-foreground">
            · {{ heading.detail }}
          </span>
        </h1>
        <h1 v-else class="truncate font-sans text-[15px] font-semibold">{{ stepText }}</h1>
      </div>
      <div id="focus-actions" class="flex flex-wrap items-center gap-2" />
    </header>
    <OfflineBanner />
    <p
      class="flex items-center gap-2 border-b border-hairline bg-info-soft px-4 py-2 text-sm text-info md:hidden"
    >
      <MonitorSmartphone class="size-4 shrink-0" aria-hidden="true" />
      Editing needs a larger screen. You can look around here.
    </p>
    <main id="main" tabindex="-1" class="flex min-h-0 flex-1 flex-col outline-none">
      <RouterView />
    </main>
  </div>
</template>
