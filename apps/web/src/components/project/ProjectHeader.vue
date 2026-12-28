<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { Users } from '@lucide/vue'
import BreadcrumbTrail from '@/components/common/BreadcrumbTrail.vue'
import { Button } from '@/components/ui/button/index.ts'
import type { Crumb } from '@/components/workspace/types.ts'

withDefaults(
  defineProps<{
    name: string
    crumbs: Crumb[]
    /** e.g. "Saved on this device · edited today". */
    status: string
    issueTo: RouteLocationRaw
    /** False hides Issue, e.g. for team members who are not Owners or Admins. */
    canIssue?: boolean
    /** Offer "Copy to team…" (personal projects, signed in). */
    canCopy?: boolean
    /** Why Test export is off, e.g. no design yet. Null: it is on. */
    testBlocked?: string | null
  }>(),
  { canIssue: true, canCopy: false, testBlocked: null },
)

const emit = defineEmits<{ 'test-export': []; 'copy-to-team': [] }>()
</script>

<template>
  <header class="flex flex-col gap-4">
    <BreadcrumbTrail :crumbs="crumbs" />
    <div class="flex flex-wrap items-end gap-4">
      <div class="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
        <h1 class="text-[34px] leading-tight font-normal">{{ name }}</h1>
        <p class="text-sm text-muted-foreground">{{ status }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button v-if="canCopy" variant="ghost" @click="emit('copy-to-team')">
          <Users aria-hidden="true" />
          Copy to team…
        </Button>
        <Button
          variant="outline"
          :disabled="testBlocked !== null"
          :title="testBlocked ?? undefined"
          @click="emit('test-export')"
        >
          Test export
        </Button>
        <Button v-if="canIssue" variant="issue" as-child>
          <RouterLink :to="issueTo">Issue a batch</RouterLink>
        </Button>
      </div>
    </div>
  </header>
</template>
