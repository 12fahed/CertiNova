<script setup lang="ts">
import { Check, TriangleAlert } from '@lucide/vue'
import type { StepId, StepItem, StepState } from '@/lib/project-steps.ts'
import { cn } from '@/lib/utils.ts'

const props = defineProps<{
  steps: StepItem[]
  projectId: string
  /** The step whose screen is open, if any. */
  activeId?: StepId | null | undefined
}>()

const stateText: Record<StepState, string> = {
  done: 'done',
  attention: 'needs attention',
  current: 'next step',
  upcoming: 'not started',
}

function pathFor(id: StepId): string {
  return `/projects/${props.projectId}/${id}`
}
</script>

<template>
  <nav aria-label="Project steps">
    <ol
      class="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-1.5 rounded-xl bg-sand p-1.5"
    >
      <li v-for="step in steps" :key="step.id" class="flex">
        <RouterLink
          :to="pathFor(step.id)"
          :aria-current="activeId === step.id ? 'step' : undefined"
          :data-state="step.state"
          :class="
            cn(
              'flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2.5 transition-colors',
              step.state === 'upcoming' ? 'hover:bg-surface/60' : 'bg-surface',
              step.state === 'current' && 'shadow-[inset_0_0_0_2px_var(--brand)]',
              activeId === step.id && 'shadow-[inset_0_0_0_2px_var(--foreground)]',
            )
          "
        >
          <span
            :class="
              cn(
                'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                step.state === 'done' && 'bg-good-soft text-good',
                step.state === 'attention' && 'bg-warn-soft text-warn',
                step.state === 'current' && 'bg-primary text-primary-foreground',
                step.state === 'upcoming' &&
                  'border-[1.5px] border-icon-muted text-muted-foreground',
              )
            "
            aria-hidden="true"
          >
            <Check v-if="step.state === 'done'" class="size-3.5" :stroke-width="2.4" />
            <TriangleAlert
              v-else-if="step.state === 'attention'"
              class="size-3.5"
              :stroke-width="2.2"
            />
            <template v-else>{{ step.number }}</template>
          </span>
          <span class="flex min-w-0 flex-col">
            <span class="text-sm font-semibold">
              {{ step.label }}<span class="sr-only">, {{ stateText[step.state] }}</span>
            </span>
            <span class="truncate text-xs text-muted-foreground">{{ step.hint }}</span>
          </span>
        </RouterLink>
      </li>
    </ol>
  </nav>
</template>
