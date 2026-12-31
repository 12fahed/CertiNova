<script setup lang="ts" generic="T extends string">
import type { Component } from 'vue'
import { cn } from '@/lib/utils.ts'

/** A segmented control: one choice of a few, as radio buttons. */
defineProps<{
  label: string
  options: readonly { value: T; label: string; icon?: Component; title?: string }[]
  disabled?: boolean
  iconsOnly?: boolean
}>()
const model = defineModel<T | null>({ required: true })

function onKey(event: KeyboardEvent, options: readonly { value: T }[]): void {
  const step =
    event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0
  if (!step) return
  event.preventDefault()
  const index = options.findIndex((o) => o.value === model.value)
  const next = options[(index + step + options.length) % options.length]!
  model.value = next.value
  const group = (event.currentTarget as HTMLElement).parentElement
  group?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus()
}
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="flex gap-1 rounded-[10px] bg-sand p-1">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      :data-value="option.value"
      :aria-checked="model === option.value"
      :aria-label="iconsOnly ? option.label : undefined"
      :title="option.title ?? (iconsOnly ? option.label : undefined)"
      :tabindex="model === option.value || (model === null && option === options[0]) ? 0 : -1"
      :disabled="disabled"
      :class="
        cn(
          'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50',
          model === option.value &&
            'bg-surface text-foreground shadow-[0_1px_2px_rgba(20,20,19,0.08)] ring-1 ring-input',
        )
      "
      @click="model = option.value"
      @keydown="onKey($event, options)"
    >
      <component :is="option.icon" v-if="option.icon" class="size-4" aria-hidden="true" />
      <span v-if="!iconsOnly || !option.icon">{{ option.label }}</span>
    </button>
  </div>
</template>
