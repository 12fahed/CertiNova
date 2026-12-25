<script setup lang="ts">
import { Plus, Sheet } from '@lucide/vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { plural } from '@/lib/format.ts'
import type { RecipientListSummary } from './types.ts'

defineProps<{ lists: RecipientListSummary[]; projectId: string }>()
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="lists-heading">
    <SectionHeading variant="serif">
      <span id="lists-heading">Recipient lists</span>
      <template #actions>
        <Button variant="ghost" size="sm" as-child>
          <RouterLink :to="`/projects/${projectId}/recipients`">
            <Plus aria-hidden="true" />
            Add list
          </RouterLink>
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
      <li v-for="list in lists" :key="list.id">
        <RouterLink
          :to="`/projects/${projectId}/recipients?list=${list.id}`"
          class="flex items-center gap-3 px-4 py-3.5 text-foreground first:rounded-t-xl last:rounded-b-xl hover:bg-sand/60"
        >
          <Sheet
            class="size-5 shrink-0 text-muted-foreground"
            :stroke-width="1.6"
            aria-hidden="true"
          />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-sm font-medium">{{ list.name }}</span>
            <span class="truncate text-xs text-muted-foreground">
              {{ plural(list.rows, 'row') }}
              <template v-if="list.source">
                · {{ list.source === 'pasted' ? 'pasted' : `from ${list.source}` }}
              </template>
            </span>
          </span>
          <Badge v-if="list.problems > 0" tone="warn">{{ plural(list.problems, 'problem') }}</Badge>
          <Badge v-else tone="good">Ready</Badge>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
