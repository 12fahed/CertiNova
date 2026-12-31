<script setup lang="ts" generic="T extends string | number">
import { cn } from '@/lib/utils.ts'

/** A row of toggle buttons; one is pressed. */
defineProps<{
  label: string
  options: readonly { value: T; label: string }[]
  disabled?: boolean
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    role="group"
    :aria-label="label"
    class="flex flex-wrap gap-1 self-start rounded-[10px] bg-sand p-1"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      :disabled="disabled"
      :class="
        cn(
          'h-8.5 rounded-[7px] px-3.5 text-[13px] font-medium text-muted-foreground disabled:opacity-50',
          model === option.value && 'bg-surface text-foreground shadow-sm ring-1 ring-input',
        )
      "
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>
