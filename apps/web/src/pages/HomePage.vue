<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { FolderSearch, Plus, SearchX, Sparkles } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Button } from '@/components/ui/button/index.ts'
import FolderGrid from '@/components/workspace/FolderGrid.vue'
import ProjectGrid from '@/components/workspace/ProjectGrid.vue'
import WorkspaceHeader from '@/components/workspace/WorkspaceHeader.vue'
import type { FolderSummary, ProjectCardData } from '@/components/workspace/types.ts'
import ReadOnlyNotice from '@/components/teams/ReadOnlyNotice.vue'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useWorkspaceDialogs } from '@/composables/useWorkspaceDialogs.ts'
import { useWorkspaceHome } from '@/composables/useWorkspaceHome.ts'

const route = useRoute()
const folderId = computed(() => {
  const id = route.params['folderId']
  return typeof id === 'string' ? id : null
})

const { workspace, folder, crumbs, folders, projects, search, loading, isEmpty, notFound } =
  useWorkspaceHome(folderId)
const dialogs = useWorkspaceDialogs()
const access = useWorkspaceAccess()
const capabilities = useCapabilities()
const copyable = computed(() => access.value.kind === 'personal' && capabilities.value.teams)
const emptyCopy = computed(() =>
  access.value.kind === 'team'
    ? 'A project holds your designs, recipient lists and issued batches. Everyone in the team sees it.'
    : 'A project holds your designs, recipient lists and issued batches. Everything stays on this device.',
)

const title = computed(() => folder.value?.name ?? 'Projects')
const searching = computed(() => search.value.trim().length > 0)

const newProject = (): void =>
  dialogs.open({ kind: 'new-project', folderId: folder.value?.id ?? null })
const newFolder = (): void =>
  dialogs.open({ kind: 'new-folder', parentId: folder.value?.id ?? null })

const named = (entry: FolderSummary | ProjectCardData) => ({ id: entry.id, name: entry.name })
</script>

<template>
  <div class="flex flex-col gap-7">
    <p v-if="loading" class="text-sm text-muted-foreground" role="status">Loading projects…</p>
    <EmptyState
      v-else-if="notFound"
      :icon="FolderSearch"
      title="Folder not found"
      description="It may have been deleted or moved."
    >
      <Button as-child><RouterLink to="/">Back to projects</RouterLink></Button>
    </EmptyState>

    <template v-else>
      <WorkspaceHeader
        v-model:search="search"
        :title="title"
        :eyebrow="workspace?.name"
        :crumbs="crumbs"
        @new-project="newProject"
        @new-folder="newFolder"
      />
      <ReadOnlyNotice :message="access.offline ? null : access.readOnlyReason" />

      <EmptyState
        v-if="isEmpty && !searching"
        :icon="Sparkles"
        :title="folder ? 'This folder is empty' : 'Make your first certificate'"
        :description="emptyCopy"
      >
        <Button v-if="access.canEdit" @click="newProject">
          <Plus aria-hidden="true" />New project
        </Button>
      </EmptyState>

      <template v-else>
        <section v-if="folders.length > 0 && !searching" class="flex flex-col gap-3">
          <SectionHeading>Folders</SectionHeading>
          <FolderGrid
            :folders="folders"
            @rename="dialogs.open({ kind: 'rename-folder', item: named($event) })"
            @delete="dialogs.open({ kind: 'delete-folder', item: named($event) })"
          />
        </section>

        <section class="flex flex-col gap-3">
          <SectionHeading>
            {{ searching ? 'Results' : folder ? 'Projects' : 'Recent projects' }}
            <template #actions>
              <span class="text-[13px] text-muted-foreground">Sorted by last edit</span>
            </template>
          </SectionHeading>
          <ProjectGrid
            v-if="projects.length > 0"
            :projects="projects"
            :copyable="copyable"
            @rename="dialogs.open({ kind: 'rename-project', item: named($event) })"
            @delete="dialogs.open({ kind: 'delete-project', item: named($event) })"
            @copy-to-team="dialogs.open({ kind: 'copy-to-team', item: named($event) })"
          />
          <EmptyState
            v-else-if="searching"
            :icon="SearchX"
            title="No projects match"
            :description="`Nothing here is called “${search.trim()}”.`"
          >
            <Button variant="outline" @click="search = ''">Clear search</Button>
          </EmptyState>
          <p v-else class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No projects in this folder yet.
          </p>
        </section>
      </template>
    </template>
  </div>
</template>
