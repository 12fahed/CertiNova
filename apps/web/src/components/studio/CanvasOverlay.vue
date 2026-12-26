<script setup lang="ts">
import { computed } from 'vue'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { selectedElements } from '@/lib/design/arrange.ts'
import { boxCorners, type Box, type Point } from '@/lib/design/geometry.ts'
import { formatLength } from '@/lib/design/units.ts'
import {
  handlePoints,
  rotateHandleScreen,
  selectionFrame,
  visibleHandles,
} from '@/lib/studio/canvas/frame.ts'
import type { CanvasGestures } from '@/lib/studio/canvas/gestures.ts'

/** Selection outlines, handles, marquee, snap guides and the size or angle readout. */
const props = defineProps<{ gestures: CanvasGestures }>()
const studio = useStudio()
const { session, selection, viewport } = studio

const HANDLE = 8
const toScreen = (p: Point) => viewport.ptToScreen(p)
const polygon = (box: Box) =>
  boxCorners(box)
    .map(toScreen)
    .map((p) => `${p.x},${p.y}`)
    .join(' ')

const selected = computed(() => {
  const doc = session.document.value
  return doc ? selectedElements(doc, selection.ids.value) : []
})
const locked = computed(() => selected.value.some((e) => e.locked))

const outlines = computed(() => {
  void viewport.state.value
  return selected.value.map((e) => ({ id: e.id, points: polygon(e), locked: e.locked }))
})

const hover = computed(() => {
  void viewport.state.value
  const id = props.gestures.hovered.value
  if (!id || props.gestures.busy.value || selection.has(id)) return null
  const element = session.document.value?.elements.find((e) => e.id === id)
  return element ? polygon(element) : null
})

const frame = computed(() => {
  void viewport.state.value
  if (!studio.editable.value || locked.value) return null
  const box = props.gestures.liveFrame.value ?? selectionFrame(selected.value)
  if (!box) return null
  const points = handlePoints(box)
  const top = toScreen(points.n)
  const rotate = rotateHandleScreen(box, toScreen)
  return {
    box,
    multi: selected.value.length > 1,
    points: polygon(box),
    handles: visibleHandles(box, viewport.state.value.zoom).map((h) => ({
      id: h,
      at: toScreen(points[h]),
    })),
    stem: { from: top, to: rotate },
    rotate,
    bottom: toScreen(boxCorners(box)[2]),
  }
})

const marquee = computed(() => {
  const rect = props.gestures.marquee.value
  if (!rect) return null
  const a = toScreen(rect)
  const b = toScreen({ x: rect.x + rect.width, y: rect.y + rect.height })
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }
})

const guides = computed(() =>
  props.gestures.guides.value.map((g, i) => {
    const a = toScreen(g.axis === 'x' ? { x: g.at, y: g.from } : { x: g.from, y: g.at })
    const b = toScreen(g.axis === 'x' ? { x: g.at, y: g.to } : { x: g.to, y: g.at })
    return { key: `${g.axis}${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }
  }),
)

const readout = computed(() => {
  const value = props.gestures.readout.value
  if (!value || !frame.value) return null
  const text =
    value.kind === 'angle'
      ? `${Math.round(value.degrees * 10) / 10}°`
      : `${formatLength(value.width, studio.unit.value)} × ${formatLength(value.height, studio.unit.value)}`
  return { text, x: frame.value.bottom.x, y: frame.value.bottom.y + 14 }
})
</script>

<template>
  <svg class="absolute inset-0 size-full overflow-visible" aria-hidden="true">
    <polygon
      v-if="hover"
      :points="hover"
      fill="none"
      stroke="var(--brand)"
      stroke-width="1"
      data-testid="hover-outline"
    />
    <polygon
      v-for="outline in outlines"
      :key="outline.id"
      :points="outline.points"
      data-testid="selection-outline"
      fill="none"
      stroke="var(--brand)"
      :stroke-width="frame && !frame.multi ? 0 : 1.5"
      :stroke-dasharray="outline.locked ? '4 3' : undefined"
    />
    <g v-if="frame" data-testid="selection-frame">
      <polygon :points="frame.points" fill="none" stroke="var(--brand)" stroke-width="1.5" />
      <line
        :x1="frame.stem.from.x"
        :y1="frame.stem.from.y"
        :x2="frame.stem.to.x"
        :y2="frame.stem.to.y"
        stroke="var(--brand)"
        stroke-width="1"
      />
      <circle
        :cx="frame.rotate.x"
        :cy="frame.rotate.y"
        r="5"
        fill="#fff"
        stroke="var(--brand)"
        stroke-width="1.5"
        data-testid="rotate-handle"
      />
      <rect
        v-for="handle in frame.handles"
        :key="handle.id"
        :x="handle.at.x - HANDLE / 2"
        :y="handle.at.y - HANDLE / 2"
        :width="HANDLE"
        :height="HANDLE"
        :transform="`rotate(${frame.box.rotation} ${handle.at.x} ${handle.at.y})`"
        rx="1.5"
        fill="#fff"
        stroke="var(--brand)"
        stroke-width="1.5"
        :data-handle="handle.id"
      />
    </g>
    <rect
      v-if="marquee"
      :x="marquee.x"
      :y="marquee.y"
      :width="marquee.width"
      :height="marquee.height"
      fill="var(--brand)"
      fill-opacity="0.08"
      stroke="var(--brand)"
      stroke-width="1"
      data-testid="marquee"
    />
    <line
      v-for="guide in guides"
      :key="guide.key"
      :x1="guide.x1"
      :y1="guide.y1"
      :x2="guide.x2"
      :y2="guide.y2"
      stroke="#E0457B"
      stroke-width="1"
      data-testid="snap-guide"
    />
  </svg>
  <span
    v-if="readout"
    class="absolute -translate-x-1/2 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-primary-foreground"
    :style="{ left: `${readout.x}px`, top: `${readout.y}px` }"
    data-testid="gesture-readout"
  >
    {{ readout.text }}
  </span>
</template>
