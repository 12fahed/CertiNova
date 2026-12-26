<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { FileImage, FileText, LoaderCircle, Upload } from '@lucide/vue'
import { describePageSize, type PageSize } from '@/lib/design/paper.ts'
import { formatBytes } from '@/lib/format.ts'
import { MAX_TEMPLATE_BYTES, TEMPLATE_ACCEPT } from '@/lib/templates/template-file.ts'
import {
  matchImageNote,
  prepareTemplate,
  type PreparedTemplate,
  type TemplatePageChoice,
} from '@/lib/templates/template.ts'
import PaperSizePicker from './PaperSizePicker.vue'

/** P4.1: pick a PNG, JPEG, WebP or PDF template, then its page size or PDF page. */
const props = withDefaults(defineProps<{ keepSize?: PageSize | undefined }>(), {
  keepSize: undefined,
})
const template = defineModel<PreparedTemplate | null>('template', { required: true })
const choice = defineModel<TemplatePageChoice>('choice', { required: true })
const pdfPage = defineModel<number>('pdfPage', { required: true })

const id = useId()
const input = ref<HTMLInputElement | null>(null)
const reading = ref(false)
const failure = ref<string | null>(null)
const dragging = ref(false)

async function accept(file: File | undefined): Promise<void> {
  if (!file) return
  reading.value = true
  failure.value = null
  try {
    const result = await prepareTemplate(file)
    if (!result.ok) {
      failure.value = result.message
      return
    }
    template.value = result.template
    pdfPage.value = 0
    if (result.template.kind === 'image' && !props.keepSize) choice.value = { kind: 'match' }
    else if (props.keepSize) choice.value = { kind: 'keep', size: props.keepSize }
  } finally {
    reading.value = false
    if (input.value) input.value.value = ''
  }
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  void accept(event.dataTransfer?.files[0])
}

const pdfPageSize = computed(() => {
  const t = template.value
  return t?.kind === 'pdf' ? (t.pages[pdfPage.value] ?? null) : null
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <label
      :for="id"
      class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
      :class="dragging ? 'bg-sand' : 'hover:bg-sand/60'"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <LoaderCircle v-if="reading" class="size-6 animate-spin text-ink-soft" aria-hidden="true" />
      <component
        :is="template.kind === 'pdf' ? FileText : FileImage"
        v-else-if="template"
        class="size-6 text-ink-soft"
        aria-hidden="true"
      />
      <Upload v-else class="size-6 text-ink-soft" aria-hidden="true" />
      <span class="text-sm font-medium">
        {{ template ? template.name : 'Choose a template file' }}
      </span>
      <span class="text-xs text-muted-foreground">
        <template v-if="template">Choose another file to replace it.</template>
        <template v-else>
          PNG, JPEG, WebP or PDF, up to {{ formatBytes(MAX_TEMPLATE_BYTES) }}. Or drop it here.
        </template>
      </span>
      <input
        :id="id"
        ref="input"
        type="file"
        class="sr-only"
        :accept="TEMPLATE_ACCEPT"
        data-testid="template-file"
        @change="accept(($event.target as HTMLInputElement).files?.[0])"
      />
    </label>
    <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
    <p
      v-if="template?.kind === 'image' && template.convertedFromWebp"
      class="text-xs text-muted-foreground"
    >
      WebP is stored as PNG so it can go into PDF files.
    </p>

    <template v-if="template?.kind === 'pdf'">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1 text-sm font-medium">
          Page
          <select
            v-model.number="pdfPage"
            class="h-10 rounded-lg border border-input bg-surface px-3 text-sm"
            :disabled="template.pages.length === 1"
          >
            <option v-for="(_, index) in template.pages" :key="index" :value="index">
              {{ index + 1 }} of {{ template.pages.length }}
            </option>
          </select>
        </label>
        <p v-if="pdfPageSize" class="pb-2 text-sm text-muted-foreground">
          The page is {{ describePageSize(pdfPageSize) }}, the size of this PDF page.
        </p>
      </div>
    </template>
    <PaperSizePicker
      v-else-if="template?.kind === 'image'"
      v-model="choice"
      :match-note="matchImageNote(template.pixels)"
      :keep-size="keepSize"
    />
  </div>
</template>
