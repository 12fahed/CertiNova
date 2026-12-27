<script setup lang="ts">
import { Plus, Sheet } from '@lucide/vue'
import ItemMenu from '@/components/common/ItemMenu.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { useWorkspaceAccess } from '@/composables/teams/useTeamWorkspace.ts'
import { formatDay, plural } from '@/lib/format.ts'
import { listPath } from '@/lib/recipients/list-entry.ts'
import type { RecipientListSummary } from './types.ts'

defineProps<{
  lists: RecipientListSummary[]
  projectId: string
  /** Rows with problems by list ID; lists without an entry were not checked. */
  problems?: ReadonlyMap<string, number>
}>()
const emit = defineEmits<{
  'new-list': []
  rename: [list: RecipientListSummary]
  delete: [list: RecipientListSummary]
}>()
const access = useWorkspaceAccess()
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="lists-heading">
    <SectionHeading variant="serif">
      <span id="lists-heading">Recipient lists</span>
      <template #actions>
        <Button v-if="access.canEdit" variant="ghost" size="sm" @click="emit('new-list')">
          <Plus aria-hidden="true" />
          Add list
        </Button>
      </template>
    </SectionHeading>
    <p
      v-if="lists.length === 0"
      class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"
    >
      No recipients yet. Import a spreadsheet or paste names.
    </p>
    <ul v-else class="divide-y divide-hairline rounded-xl border bg-surface">
      <li v-for="list in lists" :key="list.id" class="relative flex items-center">
        <RouterLink
          :to="listPath(projectId, list.id)"
          class="flex min-w-0 flex-1 items-center gap-3 py-3.5 pr-12 pl-4 text-foreground first:rounded-t-xl last:rounded-b-xl hover:bg-sand/60"
        >
          <Sheet
            class="size-5 shrink-0 text-muted-foreground"
            :stroke-width="1.6"
            aria-hidden="true"
          />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium">{{ list.name }}</span>
            <span class="truncate text-xs text-muted-foreground">
              {{ plural(list.rows, 'row') }}
              <template v-if="list.source">
                · {{ list.source === 'pasted' ? 'pasted' : `from ${list.source}` }}
              </template>
              <template v-if="list.photos > 0"> · {{ plural(list.photos, 'photo') }}</template>
              · edited {{ formatDay(list.updatedAt) }}
            </span>
          </span>
          <template v-if="problems?.has(list.id)">
            <Badge v-if="problems.get(list.id)! > 0" tone="warn">
              {{ plural(problems.get(list.id)!, 'problem') }}
            </Badge>
            <Badge v-else-if="list.rows > 0" tone="good">Ready</Badge>
          </template>
        </RouterLink>
        <ItemMenu
          :label="`Actions for ${list.name}`"
          class="absolute right-2"
          @rename="emit('rename', list)"
          @delete="emit('delete', list)"
        />
      </li>
    </ul>
  </section>
</template>
