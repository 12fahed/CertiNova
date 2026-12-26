<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ThumbnailTone } from '@/components/workspace/types.ts'
import CertificateThumb from './CertificateThumb.vue'

/**
 * Calls `load` once the thumbnail scrolls near the viewport, and again when `loadKey` changes.
 * Shows the stylised certificate until an image URL arrives, or if there is none.
 */
const props = withDefaults(
  defineProps<{
    loadKey: string
    load: () => Promise<string | null>
    kind: string
    tone: ThumbnailTone
    aspect?: 'wide' | 'card'
  }>(),
  { aspect: 'card' },
)

const root = ref<HTMLElement | null>(null)
const visible = ref(false)
const src = ref<string | undefined>(undefined)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined' || !root.value) {
    visible.value = true
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      visible.value = true
      observer?.disconnect()
    },
    { rootMargin: '200px' },
  )
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

watch(
  [visible, () => props.loadKey],
  async ([isVisible, key]) => {
    if (!isVisible) return
    const url = await props.load()
    if (key === props.loadKey) src.value = url ?? undefined
  },
  { immediate: true },
)
</script>

<template>
  <div ref="root">
    <CertificateThumb :kind="kind" :tone="tone" :src="src" :aspect="aspect" />
  </div>
</template>
