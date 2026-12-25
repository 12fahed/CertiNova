<script setup lang="ts">
import { Folder } from '@lucide/vue'
import ItemMenu from '@/components/common/ItemMenu.vue'
import { plural } from '@/lib/format.ts'
import type { FolderSummary } from './types.ts'

defineProps<{ folders: FolderSummary[] }>()
const emit = defineEmits<{ rename: [folder: FolderSummary]; delete: [folder: FolderSummary] }>()

function describe(folder: FolderSummary): string {
  const parts = []
  if (folder.folderCount > 0) parts.push(plural(folder.folderCount, 'folder'))
  parts.push(folder.projectCount > 0 ? plural(folder.projectCount, 'project') : 'Empty')
  return parts.join(' · ')
}
</script>

<template>
  <ul class="grid grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-3">
    <li v-for="folder in folders" :key="folder.id" class="relative flex">
      <RouterLink
        :to="`/folders/${folder.id}`"
        class="flex flex-1 items-center gap-3 rounded-xl border bg-surface p-3.5 pr-12 text-foreground transition-colors hover:border-border-strong"
      >
        <Folder
          class="size-[22px] shrink-0 fill-oat text-icon-muted"
          :stroke-width="1.4"
          aria-hidden="true"
        />
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-sm font-medium">{{ folder.name }}</span>
          <span class="text-xs text-muted-foreground">{{ describe(folder) }}</span>
        </span>
      </RouterLink>
      <ItemMenu
        :label="`Folder options for ${folder.name}`"
        class="absolute top-1/2 right-2 -translate-y-1/2"
        @rename="emit('rename', folder)"
        @delete="emit('delete', folder)"
      />
    </li>
  </ul>
</template>
