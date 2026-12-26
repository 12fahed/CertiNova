<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'
import { useStudio } from '@/composables/studio/useStudio.ts'

/** A workspace image asset as a small picture. */
const props = defineProps<{ sha256: string; alt: string }>()
const { render } = useStudio()
const url = ref<string | null>(null)

function release(): void {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = null
}

watch(
  () => props.sha256,
  async (sha256) => {
    release()
    const data = await render.assets.read(sha256).catch(() => undefined)
    if (!data || sha256 !== props.sha256) return
    url.value = URL.createObjectURL(new Blob([data.bytes.slice()], { type: data.mime }))
  },
  { immediate: true },
)
onScopeDispose(release)
</script>

<template>
  <img v-if="url" :src="url" :alt="alt" class="size-full object-contain" />
  <span v-else class="size-full animate-pulse bg-sand" aria-hidden="true" />
</template>
