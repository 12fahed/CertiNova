<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{
  title: string
  description?: string | undefined
  icon?: Component | undefined
}>()
</script>

<template>
  <div
    class="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface px-6 py-12 text-center"
  >
    <span v-if="icon" class="grid size-12 place-items-center rounded-full bg-sand text-ink-soft">
      <component :is="icon" class="size-5" aria-hidden="true" />
    </span>
    <h2 class="font-serif text-xl font-medium">{{ title }}</h2>
    <p v-if="description" class="max-w-md text-sm text-muted-foreground">{{ description }}</p>
    <div v-if="$slots['default']" class="flex flex-wrap justify-center gap-2 pt-2">
      <slot />
    </div>
  </div>
</template>
