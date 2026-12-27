<script setup lang="ts">
import { FolderPlus, Plus } from '@lucide/vue'
import BreadcrumbTrail from '@/components/common/BreadcrumbTrail.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import SearchBox from './SearchBox.vue'
import type { Crumb } from './types.ts'

defineProps<{
  title: string
  /** Small line above the title, e.g. the workspace name. */
  eyebrow?: string | undefined
  crumbs?: Crumb[] | undefined
}>()

const search = defineModel<string>('search', { default: '' })
const emit = defineEmits<{ 'new-project': []; 'new-folder': [] }>()
const access = useWorkspaceAccess()
</script>

<template>
  <header class="flex flex-col gap-3">
    <BreadcrumbTrail v-if="crumbs" :crumbs="crumbs" />
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex min-w-0 flex-[1_1_300px] flex-col gap-1">
        <p v-if="eyebrow && !crumbs?.length" class="text-[13px] text-muted-foreground">
          {{ eyebrow }}
        </p>
        <h1 class="text-[34px] leading-tight font-normal">{{ title }}</h1>
      </div>
      <SearchBox v-model="search" class="w-full sm:w-72" />
      <div v-if="access.canEdit" class="flex gap-2">
        <Button variant="outline" @click="emit('new-folder')">
          <FolderPlus aria-hidden="true" />
          New folder
        </Button>
        <Button @click="emit('new-project')">
          <Plus aria-hidden="true" />
          New project
        </Button>
      </div>
    </div>
  </header>
</template>
