<script setup lang="ts">
import { Clock, Monitor } from '@lucide/vue'

/** Where the files are made, and that a batch can be downloaded again. */
defineProps<{ verifiable: boolean }>()
</script>

<template>
  <ul
    class="flex flex-col gap-2.5 rounded-[14px] bg-sand px-5 py-4.5 text-sm leading-relaxed text-ink-soft"
  >
    <li class="flex gap-2.5">
      <Monitor class="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      Drawn on this device. The files are never uploaded.
    </li>
    <li class="flex gap-2.5">
      <Clock class="mt-0.5 size-4.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <template v-if="verifiable">
        You can download this batch again later. It gives the same signatures.
      </template>
      <template v-else>You can download this batch again later. It gives the same files.</template>
    </li>
  </ul>
</template>
