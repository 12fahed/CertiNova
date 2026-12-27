<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { ScrollArea } from '@/components/ui/scroll-area/index.ts'
import FolderTree from '@/components/workspace/FolderTree.vue'
import type { FolderNode, WorkspaceSummary } from '@/components/workspace/types.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import AccountArea from './AccountArea.vue'
import AppLogo from './AppLogo.vue'
import SidebarNav from './SidebarNav.vue'
import WorkspaceSwitcher from './WorkspaceSwitcher.vue'

defineProps<{
  workspace: WorkspaceSummary
  workspaces: readonly WorkspaceSummary[]
  folderTree: FolderNode[]
  activeFolderId?: string | null | undefined
}>()

const emit = defineEmits<{
  'select-workspace': [id: string]
  'create-team': []
  'new-folder': []
  'rename-folder': [node: FolderNode]
  'delete-folder': [node: FolderNode]
  'sign-in': []
}>()

const capabilities = useCapabilities()
const access = useWorkspaceAccess()
</script>

<template>
  <div class="flex h-full flex-col gap-4 px-3 py-4">
    <RouterLink to="/" class="self-start rounded-lg px-2 py-1" aria-label="CertiNova home">
      <AppLogo />
    </RouterLink>
    <WorkspaceSwitcher
      :current="workspace"
      :workspaces="workspaces"
      :teams-available="capabilities.signIn"
      :can-create-team="capabilities.teams"
      @select="emit('select-workspace', $event)"
      @create-team="emit('create-team')"
    />
    <SidebarNav />
    <section class="flex min-h-0 flex-1 flex-col gap-1" aria-labelledby="sidebar-folders">
      <div class="flex items-center justify-between pl-2.5">
        <h2
          id="sidebar-folders"
          class="font-sans text-xs font-semibold tracking-wider text-muted-foreground uppercase"
        >
          Folders
        </h2>
        <Button
          v-if="access.canEdit"
          variant="ghost"
          size="icon-sm"
          aria-label="New folder"
          @click="emit('new-folder')"
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
      <ScrollArea class="min-h-0 flex-1">
        <FolderTree
          :nodes="folderTree"
          :active-id="activeFolderId"
          @rename="emit('rename-folder', $event)"
          @delete="emit('delete-folder', $event)"
        />
        <p v-if="folderTree.length === 0" class="px-2.5 py-1 text-xs text-muted-foreground">
          No folders yet.
        </p>
      </ScrollArea>
    </section>
    <AccountArea @sign-in="emit('sign-in')" />
  </div>
</template>
