<script setup lang="ts">
import { Lock, Plus } from '@lucide/vue'
import ItemMenu from '@/components/common/ItemMenu.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { formatDay } from '@/lib/format.ts'
import { studioPath } from '@/lib/studio/design-entry.ts'
import DesignThumbnail from './DesignThumbnail.vue'
import type { DesignSummary } from './types.ts'

defineProps<{ designs: DesignSummary[]; projectId: string }>()
const emit = defineEmits<{
  'new-design': []
  rename: [design: DesignSummary]
  delete: [design: DesignSummary]
}>()
const access = useWorkspaceAccess()
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="designs-heading">
    <SectionHeading variant="serif">
      <span id="designs-heading">Designs</span>
      <template #actions>
        <Button v-if="access.canEdit" variant="ghost" size="sm" @click="emit('new-design')">
          <Plus aria-hidden="true" />
          New design
        </Button>
      </template>
    </SectionHeading>
    <p
      v-if="designs.length === 0"
      class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"
    >
      No designs yet. Start one to lay out your certificate.
    </p>
    <ul v-else class="grid grid-cols-[repeat(auto-fill,minmax(min(210px,100%),1fr))] gap-3.5">
      <li
        v-for="design in designs"
        :key="design.id"
        class="relative flex flex-col overflow-hidden rounded-xl border bg-surface text-foreground hover:border-border-strong"
      >
        <RouterLink
          :to="studioPath(projectId, design.id)"
          class="flex flex-1 flex-col after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          <DesignThumbnail
            :design-id="design.id"
            :updated-at="design.updatedAt"
            :document="design.document"
            :kind="design.kind"
            :tone="design.tone"
          />
          <span class="flex flex-col gap-1.5 px-3.5 py-3 pr-11">
            <span class="truncate text-sm font-semibold">{{ design.name }}</span>
            <span class="text-xs text-muted-foreground">
              {{ design.version === null ? 'No versions yet' : `Version ${design.version}` }}
              · edited {{ formatDay(design.updatedAt) }}
            </span>
            <span v-if="design.pageSize" class="text-xs text-muted-foreground">
              {{ design.pageSize }}
            </span>
            <Badge v-if="design.lockedBy" tone="info">
              <Lock aria-hidden="true" />
              {{ design.lockedBy }} is editing
            </Badge>
          </span>
        </RouterLink>
        <ItemMenu
          :label="`Actions for ${design.name}`"
          class="absolute right-2 bottom-2.5 z-10"
          @rename="emit('rename', design)"
          @delete="emit('delete', design)"
        />
      </li>
    </ul>
  </section>
</template>
