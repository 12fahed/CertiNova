<script setup lang="ts">
import { computed } from 'vue'
import { Maximize, Minus, Plus } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { formatZoom, MAX_ZOOM, MIN_ZOOM } from '@/lib/studio/viewport.ts'

const { viewport } = useStudio()
const zoom = computed(() => viewport.state.value.zoom)
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl'

const controls = computed(() => [
  {
    label: 'Zoom out',
    keys: `${mod} −`,
    icon: Minus,
    disabled: zoom.value <= MIN_ZOOM + 1e-6,
    run: () => viewport.zoomOut(),
  },
  {
    label: 'Zoom in',
    keys: `${mod} +`,
    icon: Plus,
    disabled: zoom.value >= MAX_ZOOM - 1e-6,
    run: () => viewport.zoomIn(),
  },
  { label: 'Fit to screen', keys: `${mod} 0`, icon: Maximize, disabled: false, run: viewport.fit },
])
</script>

<template>
  <div
    class="flex items-center gap-1 rounded-xl border border-hairline bg-surface p-1 shadow-sm"
    role="toolbar"
    aria-label="Zoom"
  >
    <template v-for="(control, index) in controls" :key="control.label">
      <span
        v-if="index === 1"
        class="min-w-12 text-center font-mono text-[13px] tabular-nums"
        role="status"
        aria-live="polite"
        :aria-label="`Zoom ${formatZoom(zoom)}`"
        >{{ formatZoom(zoom) }}</span
      >
      <Tooltip>
        <TooltipTrigger as-child>
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="control.label"
            :disabled="control.disabled"
            @click="control.run"
          >
            <component :is="control.icon" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{{ control.label }} ({{ control.keys }})</TooltipContent>
      </Tooltip>
    </template>
  </div>
</template>
