<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 26 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
    <circle cx="14" cy="12" r="10" fill="#D97757" />
    <path
      d="M9.5 12.2l3 3 6-6"
      fill="none"
      stroke="#FFFFFF"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      d="M9 20l-1.5 6 4-2 2.5 2V21.5M19 20l1.5 6-4-2"
      fill="none"
      stroke="#AE5630"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
  </svg>
</template>
