<script setup lang="ts">
import { Users } from '@lucide/vue'
import ItemMenu from '@/components/common/ItemMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu/index.ts'
import ProjectCard from './ProjectCard.vue'
import type { ProjectCardData } from './types.ts'

withDefaults(defineProps<{ projects: ProjectCardData[]; copyable?: boolean }>(), {
  copyable: false,
})
const emit = defineEmits<{
  rename: [project: ProjectCardData]
  delete: [project: ProjectCardData]
  'copy-to-team': [project: ProjectCardData]
}>()
</script>

<template>
  <ul class="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-4">
    <li v-for="project in projects" :key="project.id" class="relative flex">
      <ProjectCard :project="project" class="flex-1" />
      <ItemMenu
        :label="`Project options for ${project.name}`"
        class="absolute top-2 right-2 bg-surface/90 shadow-sm"
        @rename="emit('rename', project)"
        @delete="emit('delete', project)"
      >
        <template v-if="copyable">
          <DropdownMenuItem @select="emit('copy-to-team', project)">
            <Users aria-hidden="true" />
            Copy to team…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </template>
      </ItemMenu>
    </li>
  </ul>
</template>
