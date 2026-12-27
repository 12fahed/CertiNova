<script setup lang="ts">
import { Eye } from '@lucide/vue'

/** Why this screen is read-only for a viewer. Offline has its own banner. */
defineProps<{ message: string | null }>()
</script>

<template>
  <p
    v-if="message"
    class="flex gap-2.5 rounded-[10px] bg-info-soft px-3.5 py-3 text-sm text-info"
    role="status"
    data-testid="read-only-notice"
  >
    <Eye class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{{ message }}</span>
  </p>
</template>
