<script setup lang="ts">
import { defineAsyncComponent, ref, useId } from 'vue'
import { LoaderCircle, ScanQrCode, Upload } from '@lucide/vue'
import { useServices } from '@/composables/services.ts'
import { fragmentFromLink } from '@/lib/fragment.ts'
import { UPLOAD_MESSAGES, readUpload } from '@/lib/uploads.ts'
import UiButton from './ui/UiButton.vue'

withDefaults(defineProps<{ prominent?: boolean }>(), { prominent: false })
const emit = defineEmits<{ link: [fragment: string] }>()

const CameraDialog = defineAsyncComponent(() => import('./CameraDialog.vue'))

const services = useServices()
const id = useId()
const scanning = ref(false)
const reading = ref(false)
const dragging = ref(false)
const pasted = ref('')
const problem = ref<string | null>(null)

function found(fragment: string): void {
  problem.value = null
  emit('link', fragment)
}

function submitPaste(): void {
  const fragment = fragmentFromLink(pasted.value)
  if (!fragment) {
    problem.value = 'Paste the whole verify link. It starts with https:// and has a # in it.'
    return
  }
  pasted.value = ''
  found(fragment)
}

async function readFile(file: File | undefined): Promise<void> {
  if (!file || reading.value) return
  reading.value = true
  problem.value = null
  try {
    const result = await readUpload(file, {
      decodeQr: async () => {
        const reader = await services.qrReader()
        return (image) => reader.image(image)
      },
    })
    if (result.ok) found(result.fragment)
    else problem.value = UPLOAD_MESSAGES[result.problem]
  } catch {
    problem.value = 'This file could not be read. Try another file.'
  } finally {
    reading.value = false
  }
}

function onFileInput(event: Event): void {
  const input = event.target as HTMLInputElement
  void readFile(input.files?.[0])
  input.value = ''
}

function onDrop(event: DragEvent): void {
  dragging.value = false
  void readFile(event.dataTransfer?.files[0])
}
</script>

<template>
  <section
    id="check"
    tabindex="-1"
    :aria-labelledby="`${id}-heading`"
    class="scroll-mt-6 outline-none"
    data-testid="check"
  >
    <h2 :id="`${id}-heading`" :class="prominent ? 'sr-only' : 'font-serif text-xl font-semibold'">
      Check another certificate
    </h2>
    <div :class="['grid gap-3 md:grid-cols-3', !prominent && 'mt-4']">
      <button
        type="button"
        class="flex cursor-pointer flex-col items-start gap-2 rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:bg-sand"
        @click="scanning = true"
      >
        <ScanQrCode class="size-5 text-brand-ink" aria-hidden="true" />
        <span class="font-medium">Scan QR with camera</span>
        <span class="text-sm text-muted-foreground">Point it at the code on the certificate.</span>
      </button>

      <label
        :class="[
          'flex cursor-pointer flex-col items-start gap-2 rounded-xl border border-dashed border-border-strong p-4 transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring hover:bg-sand',
          dragging ? 'bg-sand' : 'bg-surface',
        ]"
        data-testid="upload"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <LoaderCircle
          v-if="reading"
          class="size-5 animate-spin text-brand-ink"
          aria-hidden="true"
        />
        <Upload v-else class="size-5 text-brand-ink" aria-hidden="true" />
        <span class="font-medium">Upload PDF or image</span>
        <span class="text-sm text-muted-foreground">
          {{ reading ? 'Reading the file…' : 'The certificate file, or a photo of its QR code.' }}
        </span>
        <input
          type="file"
          accept="application/pdf,image/*"
          class="sr-only"
          :disabled="reading"
          @change="onFileInput"
        />
      </label>

      <form
        class="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4"
        @submit.prevent="submitPaste"
      >
        <label :for="`${id}-paste`" class="font-medium">Paste a verify link</label>
        <input
          :id="`${id}-paste`"
          v-model="pasted"
          type="text"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="https://…/#…"
          class="h-10 w-full min-w-0 rounded-lg border border-input bg-surface px-3 font-mono text-[13px] placeholder:font-sans placeholder:text-muted-foreground"
          @input="problem = null"
        />
        <UiButton type="submit" size="sm" class="self-start" :disabled="!pasted.trim()">
          Check link
        </UiButton>
      </form>
    </div>
    <p
      v-if="problem"
      role="alert"
      class="mt-3 text-sm font-medium text-bad"
      data-testid="input-problem"
    >
      {{ problem }}
    </p>
    <CameraDialog v-if="scanning" v-model:open="scanning" @found="found" />
  </section>
</template>
