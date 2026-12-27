<script setup lang="ts">
import type { PngScale } from '@/lib/generate/index.ts'
import type { FormatType } from '@/lib/issue/options.ts'
import SegmentedChoice from './SegmentedChoice.vue'

/** "Download as": a ZIP of PDFs, one combined PDF, or PNG images at a size. */
defineProps<{ disabled?: boolean }>()
const format = defineModel<FormatType>('format', { required: true })
const scale = defineModel<PngScale>('scale', { required: true })

const formats = [
  { value: 'pdf-zip', label: 'ZIP of PDFs' },
  { value: 'pdf-combined', label: 'One combined PDF' },
  { value: 'png-zip', label: 'PNG images' },
] as const satisfies readonly { value: FormatType; label: string }[]

const scales = [
  { value: 1, label: 'Screen' },
  { value: 2, label: 'Sharp (2×)' },
  { value: 'print', label: 'Print (300 dpi)' },
] as const satisfies readonly { value: PngScale; label: string }[]
</script>

<template>
  <div class="flex flex-col gap-2">
    <span class="text-[13px] font-medium" aria-hidden="true">Download as</span>
    <SegmentedChoice v-model="format" label="Download as" :options="formats" :disabled="disabled" />
    <p v-if="format === 'pdf-combined'" class="text-[13px] text-muted-foreground">
      Over 500 certificates, the PDF is split into parts in a ZIP.
    </p>
    <div v-else-if="format === 'png-zip'" class="flex flex-wrap items-center gap-2">
      <span class="text-[13px] text-muted-foreground">Image size</span>
      <SegmentedChoice v-model="scale" label="Image size" :options="scales" :disabled="disabled" />
    </div>
  </div>
</template>
