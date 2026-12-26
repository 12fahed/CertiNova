<script setup lang="ts">
import { computed } from 'vue'
import LazyThumbnail from '@/components/common/LazyThumbnail.vue'
import type { ThumbnailTone } from '@/components/workspace/types.ts'
import { useRenderService } from '@/composables/useRenderService.ts'
import { designThumbnail } from '@/lib/render/thumbnail.ts'

/** The design drawn by the engine once the card scrolls into view. */
const props = defineProps<{
  designId: string
  updatedAt: Date
  document: unknown
  kind: string
  tone: ThumbnailTone
}>()

const render = useRenderService()
const key = computed(() => `${props.designId}:${props.updatedAt.getTime()}`)
const load = () => designThumbnail(render, key.value, props.document)
</script>

<template>
  <LazyThumbnail :load-key="key" :load="load" :kind="kind" :tone="tone" />
</template>
