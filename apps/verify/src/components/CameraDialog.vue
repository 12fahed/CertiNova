<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useServices } from '@/composables/services.ts'
import { CAMERA_MESSAGES, useCamera } from '@/composables/useCamera.ts'
import { fragmentFromLink, looksLikeVerifyLink } from '@/lib/fragment.ts'
import UiButton from './ui/UiButton.vue'
import UiDialog from './ui/UiDialog.vue'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ found: [fragment: string] }>()

const services = useServices()
const camera = useCamera()
const video = ref<HTMLVideoElement | null>(null)
const other = ref(false)
let stopped = false
let timer: ReturnType<typeof setTimeout> | undefined

const SCAN_EVERY_MS = 250

const message = computed(() => {
  const state = camera.state.value
  if (state.phase === 'failed') return CAMERA_MESSAGES[state.problem]
  if (state.phase === 'starting') return 'Starting the camera…'
  if (other.value) return 'This QR code is not a CertiNova verify link.'
  return 'Hold the QR code inside the frame.'
})

async function scan(): Promise<void> {
  if (stopped || !video.value) return
  try {
    const reader = await services.qrReader()
    const values = await reader.frame(video.value)
    const link = values.find(looksLikeVerifyLink)
    const fragment = link && fragmentFromLink(link)
    if (fragment) {
      finish()
      emit('found', fragment)
      return
    }
    other.value = values.length > 0
  } catch {
    // A frame that fails to decode is skipped.
  }
  if (!stopped) timer = setTimeout(() => void scan(), SCAN_EVERY_MS)
}

function finish(): void {
  stopped = true
  clearTimeout(timer)
  camera.stop()
  open.value = false
}

// The video sits in a portal: start once it exists.
let started = false
watch(
  video,
  async (element) => {
    if (!element || started) return
    started = true
    if (await camera.start(element)) void scan()
  },
  { immediate: true, flush: 'post' },
)
onBeforeUnmount(() => {
  stopped = true
  clearTimeout(timer)
  camera.stop()
})
</script>

<template>
  <UiDialog
    v-model:open="open"
    title="Scan the QR code"
    description="The picture stays on this device."
    wide
  >
    <div class="relative overflow-hidden rounded-xl bg-[#141413]">
      <video
        ref="video"
        class="aspect-[4/3] w-full object-cover"
        playsinline
        muted
        autoplay
        aria-label="Camera view"
      />
      <div
        v-if="camera.state.value.phase === 'on'"
        class="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-white/80"
        aria-hidden="true"
      />
    </div>
    <p
      role="status"
      :class="[
        'text-sm',
        camera.state.value.phase === 'failed' ? 'font-medium text-bad' : 'text-muted-foreground',
      ]"
      data-testid="camera-status"
    >
      {{ message }}
    </p>
    <div class="flex justify-end">
      <UiButton variant="outline" @click="finish">Cancel</UiButton>
    </div>
  </UiDialog>
</template>
