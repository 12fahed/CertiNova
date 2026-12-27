<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import { Check, Copy, Flag } from '@lucide/vue'
import UiButton from './ui/UiButton.vue'

const props = defineProps<{
  url: string
  /** The LinkedIn link, only for verified certificates. */
  linkedInUrl: string | null
  /** The key to report, when the directory knows it. */
  reportKeyId: string | null
}>()

const ReportDialog = defineAsyncComponent(() => import('./ReportDialog.vue'))

const copied = ref<'done' | 'failed' | null>(null)
const reporting = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copyLink(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.url)
    copied.value = 'done'
  } catch {
    copied.value = 'failed'
  }
  clearTimeout(timer)
  timer = setTimeout(() => (copied.value = null), 4000)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="flex flex-wrap items-center gap-3" data-testid="actions">
    <UiButton
      v-if="linkedInUrl"
      as="a"
      :href="linkedInUrl"
      target="_blank"
      rel="noopener noreferrer"
    >
      Add to LinkedIn
    </UiButton>
    <UiButton variant="outline" @click="copyLink">
      <Check v-if="copied === 'done'" aria-hidden="true" />
      <Copy v-else aria-hidden="true" />
      Copy link
    </UiButton>
    <span role="status" class="text-sm text-muted-foreground">
      <template v-if="copied === 'done'">Link copied</template>
      <template v-else-if="copied === 'failed'"
        >Couldn’t copy. Copy it from the address bar.</template
      >
    </span>
    <UiButton
      v-if="reportKeyId"
      variant="link"
      size="sm"
      class="ml-auto px-0 text-muted-foreground"
      @click="reporting = true"
    >
      <Flag aria-hidden="true" />
      Report this issuer
    </UiButton>
    <ReportDialog v-if="reportKeyId && reporting" v-model:open="reporting" :key-id="reportKeyId" />
  </div>
</template>
