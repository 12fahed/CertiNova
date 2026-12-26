<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import { FolderOpen, Images, Upload } from '@lucide/vue'
import type { RecipientPhoto } from '@certinova/storage'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { errorMessage } from '@/lib/errors.ts'
import { plural } from '@/lib/format.ts'
import { droppedPhotos } from '@/lib/recipients/dropped-files.ts'
import {
  readPhotoFolder,
  readPhotoZip,
  type FolderFile,
  type PhotoFiles,
} from '@/lib/recipients/photo-files.ts'
import { matchPhotos } from '@/lib/recipients/photo-match.ts'
import {
  preparePhotos,
  type FailedPhoto,
  type PhotoCodec,
  type PreparedPhoto,
} from '@/lib/recipients/photos.ts'
import { cn } from '@/lib/utils.ts'

/** P5.7: photos from a ZIP or a folder, matched to rows by the file names in the photo column. */
const props = withDefaults(
  defineProps<{
    /** Each row's photo file name, in list order. */
    values: readonly string[]
    /** The list's photos, refreshed after saving. */
    photos: readonly RecipientPhoto[]
    store: (
      photos: readonly PreparedPhoto[],
      options: { signal: AbortSignal; onProgress: (done: number, total: number) => void },
    ) => Promise<void>
    codec?: PhotoCodec | undefined
  }>(),
  { codec: undefined },
)
const open = defineModel<boolean>('open', { required: true })

type Phase = 'pick' | 'read' | 'prepare' | 'save' | 'done'
const id = useId()
const phase = ref<Phase>('pick')
const progress = ref({ done: 0, total: 0 })
const failure = ref<string | null>(null)
const dragging = ref(false)
const skipped = shallowRef<PhotoFiles['skipped']>([])
const failed = shallowRef<FailedPhoto[]>([])
const added = ref(0)
const zipInput = ref<HTMLInputElement | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)
let abort: AbortController | null = null

watch(open, (isOpen) => {
  if (isOpen) {
    phase.value = 'pick'
    failure.value = null
    added.value = 0
    skipped.value = []
    failed.value = []
  } else abort?.abort()
})

const report = computed(() => matchPhotos(props.values, props.photos))
const working = computed(() => ['read', 'prepare', 'save'].includes(phase.value))
const status = computed(() => {
  const { done, total } = progress.value
  if (phase.value === 'read') return 'Reading files…'
  if (phase.value === 'prepare') return `Preparing photo ${done} of ${total}…`
  if (phase.value === 'save') return `Saving ${done} of ${total}…`
  return ''
})

async function run(read: () => Promise<PhotoFiles>): Promise<void> {
  abort?.abort()
  const controller = new AbortController()
  abort = controller
  failure.value = null
  phase.value = 'read'
  try {
    const files = await read()
    skipped.value = files.skipped
    progress.value = { done: 0, total: files.files.length }
    phase.value = 'prepare'
    const prepared = await preparePhotos(files.files, {
      ...(props.codec && { codec: props.codec }),
      signal: controller.signal,
      onProgress: (done, total) => (progress.value = { done, total }),
    })
    failed.value = prepared.failed
    controller.signal.throwIfAborted()
    phase.value = 'save'
    progress.value = { done: 0, total: prepared.photos.length }
    await props.store(prepared.photos, {
      signal: controller.signal,
      onProgress: (done, total) => (progress.value = { done, total }),
    })
    added.value = prepared.photos.length
    phase.value = 'done'
  } catch (error) {
    if (controller.signal.aborted) {
      phase.value = 'pick'
      failure.value = 'Stopped. Photos saved before you stopped are kept.'
    } else {
      phase.value = 'pick'
      failure.value = errorMessage(error)
    }
  }
}

function fromZip(file: File | undefined): void {
  if (file) void run(async () => readPhotoZip(new Uint8Array(await file.arrayBuffer())))
}

function fromFolder(files: ArrayLike<FolderFile> | null | undefined): void {
  if (files && files.length > 0) void run(() => readPhotoFolder(files))
}

async function onDrop(event: DragEvent): Promise<void> {
  dragging.value = false
  if (!event.dataTransfer) return
  const dropped = await droppedPhotos(event.dataTransfer)
  if (dropped.kind === 'zip') fromZip(dropped.file)
  else if (dropped.kind === 'files') fromFolder(dropped.files)
}

function cancel(): void {
  abort?.abort()
}

const SKIP_REASONS = {
  'too-large': 'too large',
  'not-image': 'not a PNG, JPEG or WebP image',
  unsupported: 'packed in a way this cannot read',
} as const
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92svh] max-w-xl overflow-y-auto" :aria-describedby="`${id}-desc`">
      <DialogHeader>
        <DialogTitle>Add photos</DialogTitle>
        <DialogDescription :id="`${id}-desc`">
          Each photo matches the row whose photo column has its file name, with or without the
          extension.
        </DialogDescription>
      </DialogHeader>

      <div
        v-if="phase === 'pick'"
        :class="
          cn(
            'flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong px-6 py-7 text-center',
            dragging && 'border-ring bg-brand-soft',
          )
        "
        data-testid="photo-drop-zone"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <Images class="size-6 text-ink-soft" :stroke-width="1.5" aria-hidden="true" />
        <p class="text-sm">Drop a ZIP or a folder of photos here, or</p>
        <div class="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="outline" @click="zipInput?.click()">
            <Upload aria-hidden="true" />
            Choose a ZIP
          </Button>
          <Button type="button" variant="outline" @click="folderInput?.click()">
            <FolderOpen aria-hidden="true" />
            Choose a folder
          </Button>
        </div>
        <p class="text-xs text-muted-foreground">
          PNG, JPEG or WebP. Large photos are scaled down to 1600 px.
        </p>
        <input
          ref="zipInput"
          type="file"
          accept=".zip,application/zip"
          class="sr-only"
          tabindex="-1"
          aria-label="ZIP of photos"
          @change="fromZip(($event.target as HTMLInputElement).files?.[0])"
        />
        <input
          ref="folderInput"
          type="file"
          webkitdirectory
          multiple
          class="sr-only"
          tabindex="-1"
          aria-label="Folder of photos"
          @change="fromFolder(($event.target as HTMLInputElement).files)"
        />
      </div>

      <div v-else-if="working" class="flex flex-col gap-2" role="status" aria-live="polite">
        <p class="text-sm">{{ status }}</p>
        <progress
          class="h-2 w-full accent-primary"
          :max="Math.max(progress.total, 1)"
          :value="progress.done"
        />
      </div>

      <div v-else class="flex flex-col gap-3 text-sm" data-testid="photo-summary">
        <p class="font-medium">{{ plural(added, 'photo') }} added.</p>
        <ul class="flex flex-col gap-1.5">
          <li class="flex gap-2">
            <span class="rounded-full bg-good-soft px-2 py-0.5 text-xs font-semibold text-good">
              {{ report.matched.toLocaleString('en-US') }}{{ ' ' }}
            </span>
            {{ report.matched === 1 ? 'row has its photo' : 'rows have their photo' }}
          </li>
          <li v-if="report.rowsWithoutPhoto.length > 0" class="flex gap-2">
            <span class="rounded-full bg-bad-soft px-2 py-0.5 text-xs font-semibold text-bad">
              {{ report.rowsWithoutPhoto.length.toLocaleString('en-US') }}{{ ' ' }}
            </span>
            {{ report.rowsWithoutPhoto.length === 1 ? 'row has' : 'rows have' }} no matching photo
          </li>
          <li v-if="report.unmatchedFiles.length > 0" class="flex flex-col gap-1">
            <span class="flex gap-2">
              <span class="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-semibold text-warn">
                {{ report.unmatchedFiles.length.toLocaleString('en-US') }}{{ ' ' }}
              </span>
              {{ report.unmatchedFiles.length === 1 ? 'photo matches' : 'photos match' }} no row
            </span>
            <span class="pl-1 text-xs text-muted-foreground">
              {{
                report.unmatchedFiles
                  .slice(0, 8)
                  .map((photo) => photo.fileName)
                  .join(', ')
              }}<template v-if="report.unmatchedFiles.length > 8">, …</template>
            </span>
          </li>
          <li v-for="item in report.ambiguous.slice(0, 5)" :key="item.value" class="text-warn">
            “{{ item.value }}” matches
            {{ item.photos.map((photo) => photo.fileName).join(' and ') }}. Use the full file name.
          </li>
          <li v-if="skipped.length + failed.length > 0" class="text-muted-foreground">
            Skipped {{ plural(skipped.length + failed.length, 'file') }}:
            {{
              [
                ...skipped.slice(0, 4).map((file) => `${file.path} (${SKIP_REASONS[file.reason]})`),
                ...failed.slice(0, 4).map((file) => `${file.path} (could not be read)`),
              ].join(', ')
            }}
          </li>
        </ul>
      </div>

      <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
      <DialogFooter>
        <Button v-if="working" type="button" variant="outline" @click="cancel">Stop</Button>
        <Button v-else type="button" @click="open = false">
          {{ phase === 'done' ? 'Done' : 'Close' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
