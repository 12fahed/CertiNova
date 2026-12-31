<script setup lang="ts">
import { computed } from 'vue'
import { useOptionalCapabilities } from '@/composables/useCapabilities.ts'
import type { PngScale } from '@/lib/generate/index.ts'
import type { FormatType } from '@/lib/issue/options.ts'
import SegmentedChoice from './SegmentedChoice.vue'

/**
 * "Download as": a ZIP of PDFs, one combined PDF, or PNG images at a size. The desktop app saves
 * PDF and PNG files straight into a folder, or into a ZIP.
 */
defineProps<{ disabled?: boolean }>()
const format = defineModel<FormatType>('format', { required: true })
const scale = defineModel<PngScale>('scale', { required: true })
const folder = defineModel<boolean>('folder', { default: false })

const capabilities = useOptionalCapabilities()
const folders = computed(() => capabilities?.value.exportToFolder ?? false)

const formats = computed(
  () =>
    [
      { value: 'pdf-zip', label: folders.value ? 'PDF files' : 'ZIP of PDFs' },
      { value: 'pdf-combined', label: 'One combined PDF' },
      { value: 'png-zip', label: 'PNG images' },
    ] as const satisfies readonly { value: FormatType; label: string }[],
)

const scales = [
  { value: 1, label: 'Screen' },
  { value: 2, label: 'Sharp (2×)' },
  { value: 'print', label: 'Print (300 dpi)' },
] as const satisfies readonly { value: PngScale; label: string }[]

const destinations = [
  { value: 'folder', label: 'Files in a folder' },
  { value: 'zip', label: 'One ZIP file' },
] as const
const destination = computed<'folder' | 'zip'>({
  get: () => (folder.value ? 'folder' : 'zip'),
  set: (value) => (folder.value = value === 'folder'),
})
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
    <div v-if="folders && format !== 'pdf-combined'" class="flex flex-wrap items-center gap-2">
      <span class="text-[13px] text-muted-foreground">Save as</span>
      <SegmentedChoice
        v-model="destination"
        label="Save as"
        :options="destinations"
        :disabled="disabled"
      />
    </div>
  </div>
</template>
