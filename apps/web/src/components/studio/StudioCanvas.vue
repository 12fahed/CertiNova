<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useCanvasGestures } from '@/composables/studio/useCanvasGestures.ts'
import { useCanvasHost } from '@/composables/studio/useCanvasHost.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import CanvasOverlay from './CanvasOverlay.vue'
import ZoomControls from './ZoomControls.vue'

/**
 * The page on #ECEAE2. Layers, bottom up: page shadow, painted canvas, overlay with selection
 * handles, marquee and snap guides. Pointer input goes through the gesture controller.
 */
const props = withDefaults(defineProps<{ interactive?: boolean }>(), { interactive: true })

const studio = useStudio()
const { viewport, session } = studio
const container = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const hintId = useId()
useCanvasHost(studio, container, canvas)
const { gestures, handlers } = useCanvasGestures(studio, container, () => props.interactive)

const pageStyle = computed(() => {
  const page = session.document.value?.page
  if (!page) return { display: 'none' }
  const { zoom, panX, panY } = viewport.state.value
  return {
    left: `${panX}px`,
    top: `${panY}px`,
    width: `${page.width * zoom}px`,
    height: `${page.height * zoom}px`,
  }
})

// Messages fade after a while; a new one restarts the clock.
let timer: ReturnType<typeof setTimeout> | undefined
watch(studio.message, (text) => {
  clearTimeout(timer)
  if (text) timer = setTimeout(() => (studio.message.value = null), 6000)
})
</script>

<template>
  <section
    aria-label="Canvas"
    class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[#ECEAE2] dark:bg-[#2b2a27]"
  >
    <!-- An application: screen readers pass the arrow keys through to move layers. -->
    <div
      ref="container"
      class="relative min-h-0 flex-1 touch-none overflow-hidden outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      data-testid="studio-canvas"
      :data-canvas-keys="interactive ? '' : undefined"
      :tabindex="interactive ? 0 : undefined"
      :role="interactive ? 'application' : undefined"
      :aria-label="interactive ? 'Design canvas' : undefined"
      :aria-describedby="interactive ? hintId : undefined"
      :style="{ cursor: gestures.cursor.value }"
      @pointerdown="handlers.onPointerDown"
      @pointermove="handlers.onPointerMove"
      @pointerup="handlers.onPointerUp"
      @pointercancel="handlers.onPointerCancel"
      @pointerleave="handlers.onPointerLeave"
      @dblclick="handlers.onDoubleClick"
      @wheel="handlers.onWheel"
      @auxclick.prevent
    >
      <div
        class="pointer-events-none absolute bg-white shadow-[0_30px_60px_-30px_rgba(20,20,19,0.35),0_0_0_1px_rgba(20,20,19,0.06)]"
        :style="pageStyle"
        aria-hidden="true"
      />
      <canvas
        ref="canvas"
        class="absolute inset-0 size-full"
        role="img"
        :aria-label="`Certificate preview of ${session.design.value?.name ?? 'the design'}`"
      />
      <div class="pointer-events-none absolute inset-0">
        <CanvasOverlay v-if="interactive" :gestures="gestures" />
        <slot name="overlay" />
      </div>
    </div>
    <p :id="hintId" class="sr-only">
      Arrow keys move the selected layers, Shift with an arrow moves 10 points. Select layers in the
      Layers list.
    </p>
    <p
      v-if="interactive && studio.message.value"
      class="absolute top-3 left-1/2 max-w-[80%] -translate-x-1/2 rounded-lg bg-primary px-3 py-1.5 text-center text-xs text-primary-foreground shadow"
      role="status"
      data-testid="canvas-status"
    >
      {{ studio.message.value }}
    </p>
    <ZoomControls class="absolute bottom-4 left-1/2 -translate-x-1/2" />
  </section>
</template>
