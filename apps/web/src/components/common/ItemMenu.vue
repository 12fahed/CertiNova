<script setup lang="ts">
import { Ellipsis, Pencil, Trash2 } from '@lucide/vue'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { cn } from '@/lib/utils.ts'

/**
 * Rename and delete for one item. `label` names the item for screen readers. Hidden where the
 * workspace is read-only (team viewers, or offline).
 */
defineProps<{ label: string; class?: string }>()
const emit = defineEmits<{ rename: []; delete: [] }>()
const access = useWorkspaceAccess()
</script>

<template>
  <DropdownMenu v-if="access.canEdit">
    <DropdownMenuTrigger
      :aria-label="label"
      :class="
        cn(
          'grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-sand hover:text-foreground data-[state=open]:bg-sand',
          $props.class,
        )
      "
    >
      <Ellipsis class="size-4" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="min-w-40">
      <slot />
      <DropdownMenuItem @select="emit('rename')">
        <Pencil aria-hidden="true" />
        Rename
      </DropdownMenuItem>
      <DropdownMenuItem class="text-bad data-[highlighted]:bg-bad-soft" @select="emit('delete')">
        <Trash2 aria-hidden="true" />
        Delete
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
