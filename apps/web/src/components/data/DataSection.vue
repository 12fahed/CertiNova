<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ title: string; tone?: 'default' | 'danger' }>()
const id = useId()
</script>

<template>
  <section
    :aria-labelledby="id"
    :class="
      tone === 'danger'
        ? 'flex flex-col gap-3 rounded-xl border border-bad/40 bg-bad-soft p-5'
        : 'flex flex-col gap-3 rounded-xl border bg-surface p-5'
    "
  >
    <div class="flex items-center gap-2">
      <slot name="icon" />
      <h2 :id="id" :class="['text-xl font-medium', tone === 'danger' && 'text-bad']">
        {{ title }}
      </h2>
    </div>
    <slot />
  </section>
</template>
