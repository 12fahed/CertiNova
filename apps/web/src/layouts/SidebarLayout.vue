<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import MobileTopBar from '@/components/layout/MobileTopBar.vue'
import OfflineBanner from '@/components/teams/OfflineBanner.vue'
import type { FolderNode } from '@/components/workspace/types.ts'
import { useCloseOnNavigate } from '@/composables/useCloseOnNavigate.ts'
import { useWorkspaceDialogs } from '@/composables/useWorkspaceDialogs.ts'
import { useWorkspaceNav } from '@/composables/useWorkspaceNav.ts'

const route = useRoute()
const router = useRouter()
const { workspace, workspaces, folderTree, selectWorkspace } = useWorkspaceNav()
const dialogs = useWorkspaceDialogs()
const menuOpen = useCloseOnNavigate()

const activeFolderId = computed(() => {
  const id = route.params['folderId']
  return typeof id === 'string' ? id : null
})

const sidebarProps = computed(() => ({
  workspace: workspace.value,
  workspaces: workspaces.value,
  folderTree: folderTree.value,
  activeFolderId: activeFolderId.value,
}))

async function onSelectWorkspace(id: string): Promise<void> {
  if (id === workspace.value.id) return
  await selectWorkspace(id)
  await router.push('/')
}

const item = (node: FolderNode) => ({ id: node.id, name: node.name })

const sidebarEvents = {
  'select-workspace': onSelectWorkspace,
  'create-team': () => dialogs.open({ kind: 'new-team' }),
  'new-folder': () => dialogs.open({ kind: 'new-folder', parentId: activeFolderId.value }),
  'rename-folder': (node: FolderNode) => dialogs.open({ kind: 'rename-folder', item: item(node) }),
  'delete-folder': (node: FolderNode) => dialogs.open({ kind: 'delete-folder', item: item(node) }),
}
</script>

<template>
  <div class="min-h-svh md:flex">
    <MobileTopBar v-model:open="menuOpen">
      <template #menu>
        <AppSidebar v-bind="sidebarProps" v-on="sidebarEvents" />
      </template>
    </MobileTopBar>
    <aside
      class="sticky top-0 hidden h-svh w-64 shrink-0 border-r border-hairline bg-sidebar md:block"
      aria-label="Sidebar"
    >
      <AppSidebar v-bind="sidebarProps" v-on="sidebarEvents" />
    </aside>
    <div class="flex min-w-0 flex-1 flex-col">
      <OfflineBanner />
      <main
        id="main"
        tabindex="-1"
        class="min-w-0 flex-1 px-5 pt-6 pb-12 md:px-10 md:pt-7 outline-none"
      >
        <RouterView />
      </main>
    </div>
  </div>
</template>
