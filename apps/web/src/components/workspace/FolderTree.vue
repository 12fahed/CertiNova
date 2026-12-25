<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import FolderTreeItem from './FolderTreeItem.vue'
import type { FolderNode } from './types.ts'

const props = defineProps<{
  nodes: FolderNode[]
  activeId?: string | null | undefined
}>()

const emit = defineEmits<{ rename: [node: FolderNode]; delete: [node: FolderNode] }>()

const expanded = ref(new Set<string>())

function ancestorsOf(nodes: FolderNode[], id: string, trail: string[] = []): string[] | null {
  for (const node of nodes) {
    if (node.id === id) return trail
    const found = ancestorsOf(node.children, id, [...trail, node.id])
    if (found) return found
  }
  return null
}

// Keep the active folder visible.
watchEffect(() => {
  if (!props.activeId) return
  for (const id of ancestorsOf(props.nodes, props.activeId) ?? []) expanded.value.add(id)
})

function toggle(id: string): void {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}
</script>

<template>
  <ul class="flex flex-col gap-0.5 text-sm">
    <FolderTreeItem
      v-for="node in nodes"
      :key="node.id"
      :node="node"
      :depth="0"
      :expanded="expanded"
      :active-id="activeId ?? null"
      @toggle="toggle"
      @rename="emit('rename', $event)"
      @delete="emit('delete', $event)"
    />
  </ul>
</template>
