<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight } from '@lucide/vue'
import ItemMenu from '@/components/common/ItemMenu.vue'
import { cn } from '@/lib/utils.ts'
import type { FolderNode } from './types.ts'

const props = defineProps<{
  node: FolderNode
  depth: number
  expanded: Set<string>
  activeId: string | null
}>()

const emit = defineEmits<{
  toggle: [id: string]
  rename: [node: FolderNode]
  delete: [node: FolderNode]
}>()

const hasChildren = computed(() => props.node.children.length > 0)
const open = computed(() => props.expanded.has(props.node.id))
const active = computed(() => props.activeId === props.node.id)
</script>

<template>
  <li>
    <div class="group flex items-center" :style="{ paddingLeft: `${depth * 16}px` }">
      <button
        v-if="hasChildren"
        type="button"
        class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-sidebar-active"
        :aria-expanded="open"
        :aria-label="`${open ? 'Collapse' : 'Expand'} ${node.name}`"
        @click="emit('toggle', node.id)"
      >
        <ChevronRight
          :class="cn('size-3.5 transition-transform', open && 'rotate-90')"
          aria-hidden="true"
        />
      </button>
      <span v-else class="size-7 shrink-0" aria-hidden="true" />
      <RouterLink
        :to="`/folders/${node.id}`"
        :aria-current="active ? 'page' : undefined"
        :class="
          cn(
            'min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-ink-soft hover:bg-sidebar-active hover:text-foreground',
            active && 'bg-sidebar-active font-medium text-foreground',
          )
        "
      >
        {{ node.name }}
      </RouterLink>
      <ItemMenu
        :label="`Folder options for ${node.name}`"
        class="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
        @rename="emit('rename', node)"
        @delete="emit('delete', node)"
      />
    </div>
    <ul v-if="hasChildren && open" class="mt-0.5 flex flex-col gap-0.5">
      <FolderTreeItem
        v-for="child in node.children"
        :key="child.id"
        :node="child"
        :depth="depth + 1"
        :expanded="expanded"
        :active-id="activeId"
        @toggle="emit('toggle', $event)"
        @rename="emit('rename', $event)"
        @delete="emit('delete', $event)"
      />
    </ul>
  </li>
</template>
