<script setup lang="ts">
import { useId } from 'vue'

/** The card every auth screen sits in: a serif title, a line under it, then the form. */
defineProps<{ title: string; description?: string | undefined }>()
const id = useId()
</script>

<template>
  <section
    class="flex flex-col gap-5 rounded-2xl border bg-surface p-6 sm:p-8"
    :aria-labelledby="`${id}-title`"
  >
    <header class="flex flex-col gap-1.5">
      <h1 :id="`${id}-title`" tabindex="-1" class="text-[28px] leading-tight font-normal">
        {{ title }}
      </h1>
      <p v-if="description" class="text-sm text-muted-foreground">{{ description }}</p>
    </header>
    <slot />
    <footer v-if="$slots['footer']" class="flex flex-col gap-1.5 text-sm text-muted-foreground">
      <slot name="footer" />
    </footer>
  </section>
</template>
