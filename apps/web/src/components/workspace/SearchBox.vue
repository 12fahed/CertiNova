<script setup lang="ts">
import { useId } from 'vue'
import { Search } from '@lucide/vue'

withDefaults(defineProps<{ label?: string; placeholder?: string }>(), {
  label: 'Search projects',
  placeholder: 'Search projects',
})

const model = defineModel<string>({ default: '' })
const id = useId()
</script>

<template>
  <div
    class="flex h-10 items-center gap-2 rounded-lg border border-input bg-surface px-3 text-sm text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring"
  >
    <Search class="size-4 shrink-0" aria-hidden="true" />
    <label :for="id" class="sr-only">{{ label }}</label>
    <input
      :id="id"
      v-model="model"
      type="search"
      :placeholder="placeholder"
      class="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
    />
  </div>
</template>
