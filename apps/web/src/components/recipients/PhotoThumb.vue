<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import type { PhotoUrls } from '@/lib/recipients/photo-urls.ts'

/** A small photo. Grid rows mount only when visible, so this loads lazily. */
const props = defineProps<{ photoKey: string; urls: PhotoUrls; alt?: string }>()
const src = ref<string | null>(null)
let held: string | null = null

watch(
  () => props.photoKey,
  async (key) => {
    if (held) props.urls.release(held)
    held = key
    src.value = null
    const url = await props.urls.acquire(key)
    if (held === key) src.value = url
  },
  { immediate: true },
)

onScopeDispose(() => {
  if (held) props.urls.release(held)
  held = null
})
</script>

<template>
  <img
    v-if="src"
    :src="src"
    :alt="alt ?? ''"
    class="size-7 shrink-0 rounded-md bg-sand object-cover"
    decoding="async"
  />
  <span v-else class="size-7 shrink-0 rounded-md bg-sand" aria-hidden="true" />
</template>
