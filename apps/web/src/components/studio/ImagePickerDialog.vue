<script setup lang="ts">
import { ref, watch } from 'vue'
import { Upload } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { useAssetList } from '@/composables/studio/useAssetList.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { errorMessage } from '@/lib/errors.ts'
import { IMAGE_ACCEPT } from '@/lib/templates/template-file.ts'
import { prepareImage } from '@/lib/templates/template.ts'
import AssetThumb from './AssetThumb.vue'

interface PickedImage {
  readonly sha256: string
  readonly pixels: { width: number; height: number }
}

/**
 * Pick a workspace image or upload one (PNG, JPEG or WebP up to 10 MB; WebP is stored as PNG).
 * Used to add images and signatures and to swap an image layer's picture.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ title: string; description?: string | undefined }>()
const emit = defineEmits<{ pick: [PickedImage] }>()

const studio = useStudio()
const { assets, refresh } = useAssetList(studio, 'image')
const fileInput = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const failure = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  failure.value = null
  void refresh()
})

async function choose(sha256: string): Promise<void> {
  busy.value = true
  try {
    const pixels = await studio.render.imageSize(sha256)
    if (!pixels) {
      failure.value = 'That image could not be opened.'
      return
    }
    emit('pick', { sha256, pixels })
    open.value = false
  } finally {
    busy.value = false
  }
}

async function upload(file: File | undefined): Promise<void> {
  if (!file) return
  busy.value = true
  failure.value = null
  try {
    const prepared = await prepareImage(file)
    if (!prepared.ok) {
      failure.value = prepared.message
      return
    }
    const { image } = prepared
    const asset = await studio.render.assets.put({
      kind: 'image',
      name: image.name,
      mime: image.mime,
      bytes: image.bytes,
    })
    emit('pick', { sha256: asset.sha256, pixels: image.pixels })
    open.value = false
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    busy.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{{ props.title }}</DialogTitle>
        <DialogDescription>
          {{ props.description ?? 'Pick an image from this workspace or upload one.' }}
          PNG, JPEG or WebP up to 10 MB.
        </DialogDescription>
      </DialogHeader>
      <ul
        v-if="assets.length > 0"
        class="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto"
        aria-label="Workspace images"
        data-testid="image-assets"
      >
        <li v-for="asset in assets" :key="asset.id">
          <button
            type="button"
            class="flex aspect-square w-full flex-col overflow-hidden rounded-lg border border-border bg-[repeating-conic-gradient(#f0eee6_0_25%,#fff_0_50%)] bg-[length:12px_12px] p-1 hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            :disabled="busy"
            :title="asset.name"
            @click="choose(asset.sha256)"
          >
            <AssetThumb :sha256="asset.sha256" :alt="asset.name" />
          </button>
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">No images in this workspace yet.</p>
      <div class="flex items-center justify-between gap-3">
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <span v-else />
        <Button variant="outline" :disabled="busy" @click="fileInput?.click()">
          <Upload aria-hidden="true" />
          {{ busy ? 'Working…' : 'Upload image' }}
        </Button>
      </div>
      <input
        ref="fileInput"
        type="file"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        :accept="IMAGE_ACCEPT"
        data-testid="image-file"
        @change="upload(($event.target as HTMLInputElement).files?.[0])"
      />
    </DialogContent>
  </Dialog>
</template>
