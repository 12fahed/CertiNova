<script setup lang="ts">
import ItemMenu from '@/components/common/ItemMenu.vue'
import ProjectCard from './ProjectCard.vue'
import type { ProjectCardData } from './types.ts'

defineProps<{ projects: ProjectCardData[] }>()
const emit = defineEmits<{
  rename: [project: ProjectCardData]
  delete: [project: ProjectCardData]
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
      />
    </li>
  </ul>
</template>
