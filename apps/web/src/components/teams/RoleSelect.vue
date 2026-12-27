<script setup lang="ts">
import type { TeamRole } from '@certinova/storage'
import { roleLabels } from '@/lib/teams/roles.ts'

/** A native select: keyboard and screen readers work as people expect. */
defineProps<{ roles: readonly TeamRole[]; label: string; disabled?: boolean }>()
const model = defineModel<TeamRole>({ required: true })
</script>

<template>
  <select
    v-model="model"
    :aria-label="label"
    :disabled="disabled"
    class="h-8 rounded-lg border border-input bg-surface px-2 text-[13px] text-foreground disabled:opacity-50"
  >
    <option v-for="role in roles" :key="role" :value="role">{{ roleLabels[role] }}</option>
  </select>
</template>
