<script setup lang="ts">
import type { RecipientList } from '@certinova/storage'
import type { DesignChoice } from '@/composables/issue/issue-sources.ts'
import { plural } from '@/lib/format.ts'

/** P6.1: the design and the recipient list a batch issues. */
defineProps<{
  designs: readonly DesignChoice[]
  lists: readonly RecipientList[]
  disabled?: boolean
}>()
const designId = defineModel<string | null>('designId', { required: true })
const listId = defineModel<string | null>('listId', { required: true })

const selectClass =
  'h-10 w-full min-w-0 rounded-lg border border-input bg-surface px-2.5 text-sm font-normal disabled:opacity-50'
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <label class="flex min-w-0 flex-col gap-1.5 text-[13px] font-medium">
      Design
      <select v-model="designId" :class="selectClass" :disabled="disabled || designs.length === 0">
        <option v-if="designs.length === 0" :value="null">No designs yet</option>
        <option v-for="design in designs" :key="design.id" :value="design.id">
          {{ design.name }}<template v-if="design.version"> · v{{ design.version }}</template>
        </option>
      </select>
    </label>
    <label class="flex min-w-0 flex-col gap-1.5 text-[13px] font-medium">
      Recipients
      <select v-model="listId" :class="selectClass" :disabled="disabled || lists.length === 0">
        <option v-if="lists.length === 0" :value="null">No lists yet</option>
        <option v-for="list in lists" :key="list.id" :value="list.id">
          {{ list.name }} · {{ plural(list.rowCount, 'row') }}
        </option>
      </select>
    </label>
  </div>
</template>
