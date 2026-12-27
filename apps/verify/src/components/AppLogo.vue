<script setup lang="ts">
withDefaults(defineProps<{ withName?: boolean; size?: number }>(), { withName: true, size: 24 })
</script>

<template>
  <span class="inline-flex items-center gap-2.5">
    <svg :width="size" :height="size" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="12" r="10" fill="var(--brand)" />
      <path
        d="M9.5 12.2l3 3 6-6"
        fill="none"
        stroke="#ffffff"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M9 20l-1.5 6 4-2 2.5 2V21.5M19 20l1.5 6-4-2"
        fill="none"
        stroke="var(--action)"
        stroke-width="1.6"
        stroke-linejoin="round"
      />
    </svg>
    <span v-if="withName" class="font-serif text-lg font-semibold">CertiNova</span>
  </span>
</template>
