<script setup lang="ts">
import { Check, ChevronsUpDown, Users } from '@lucide/vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import type { WorkspaceSummary } from '@/components/workspace/types.ts'

defineProps<{
  current: WorkspaceSummary
  workspaces: readonly WorkspaceSummary[]
  /** Show the team entry at all (web only). */
  teamsAvailable: boolean
  /** Signed in, so teams can be created. */
  canCreateTeam: boolean
}>()

const emit = defineEmits<{ select: [id: string]; 'create-team': [] }>()

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger
      class="flex w-full items-center gap-2.5 rounded-[10px] border bg-surface px-2.5 py-2 text-left hover:border-border-strong"
    >
      <span
        class="grid size-[30px] shrink-0 place-items-center rounded-lg bg-oat text-[13px] font-semibold"
        aria-hidden="true"
      >
        {{ initials(current.name) }}
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-sm font-semibold">{{ current.name }}</span>
        <span class="truncate text-xs text-muted-foreground">{{ current.detail }}</span>
      </span>
      <ChevronsUpDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="sr-only">Switch workspace</span>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" class="w-64">
      <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
      <DropdownMenuItem
        v-for="workspace in workspaces"
        :key="workspace.id"
        @select="emit('select', workspace.id)"
      >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate">{{ workspace.name }}</span>
          <span class="truncate text-xs text-muted-foreground">{{ workspace.detail }}</span>
        </span>
        <Check v-if="workspace.id === current.id" aria-label="Current workspace" />
      </DropdownMenuItem>
      <template v-if="teamsAvailable">
        <DropdownMenuSeparator />
        <DropdownMenuItem :disabled="!canCreateTeam" @select="emit('create-team')">
          <Users aria-hidden="true" />
          <span class="flex flex-col">
            <span>New team workspace</span>
            <span v-if="!canCreateTeam" class="text-xs text-muted-foreground">
              Sign in to work with a team
            </span>
          </span>
        </DropdownMenuItem>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
