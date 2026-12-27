<script setup lang="ts">
import { CircleAlert } from '@lucide/vue'

/** Why the last submit failed. Announced when it appears. */
defineProps<{ message: string | null }>()
</script>

<template>
  <p
    v-if="message"
    class="flex gap-2 rounded-[10px] bg-bad-soft px-3.5 py-3 text-sm text-bad"
    role="alert"
  >
    <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{{ message }}</span>
  </p>
</template>
