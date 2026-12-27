<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ name: string | null; email: string | null }>()

const initials = computed(() => {
  const source = props.name?.trim() || props.email?.split('@')[0] || '?'
  return source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')
})
</script>

<template>
  <span
    class="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
    aria-hidden="true"
  >
    {{ initials }}
  </span>
</template>
