<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { loadTurnstile, type TurnstileApi } from '@/lib/accounts/turnstile.ts'

/** Cloudflare's human check. The script loads when this mounts, not before. */
const props = defineProps<{ siteKey: string }>()
const token = defineModel<string | null>({ required: true })

const host = ref<HTMLElement | null>(null)
const failed = ref(false)
let api: TurnstileApi | null = null
let widget: string | null = null

onMounted(async () => {
  try {
    api = await loadTurnstile()
    if (!host.value) return
    widget = api.render(host.value, {
      sitekey: props.siteKey,
      theme: 'auto',
      size: 'flexible',
      callback: (value) => (token.value = value),
      'expired-callback': () => (token.value = null),
      'error-callback': () => (token.value = null),
    })
  } catch {
    failed.value = true
  }
})

onBeforeUnmount(() => {
  if (api && widget) api.remove(widget)
})

/** Tokens work once: ask for a new one after each attempt. */
function reset(): void {
  token.value = null
  if (api && widget) api.reset(widget)
}

defineExpose({ reset })
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div ref="host" class="min-h-[65px]" />
    <p v-if="failed" class="text-sm text-bad" role="alert">
      The human check couldn’t load. Check your connection, then reload the page.
    </p>
  </div>
</template>
