<script setup lang="ts">
import { computed } from 'vue'
import { ImageOff, LoaderCircle } from '@lucide/vue'
import type { RedrawState } from '@/composables/useRedraw.ts'

const props = defineProps<{ state: RedrawState; alt: string }>()

const MESSAGES = {
  not_published: 'The issuer didn’t publish the certificate’s design, so it can’t be shown.',
  mismatch: 'The published design doesn’t match this certificate, so it isn’t shown.',
  unreachable: 'The certificate picture could not be loaded. The check above is not affected.',
  draw: 'The certificate picture could not be drawn in this browser. The check above is not affected.',
} as const

const message = computed(() =>
  props.state.phase === 'failed' ? MESSAGES[props.state.problem] : null,
)
</script>

<template>
  <figure class="flex flex-col gap-3" data-testid="figure" :data-phase="state.phase">
    <div
      class="relative overflow-hidden rounded-xl border border-border bg-surface shadow-[0_12px_40px_-24px_rgba(20,20,19,0.45)]"
    >
      <img
        v-if="state.phase === 'ready'"
        :src="state.src"
        :width="state.width"
        :height="state.height"
        :alt="alt"
        class="block h-auto w-full"
      />
      <div
        v-else
        class="grid aspect-[1.414] place-items-center bg-sand p-6 text-center text-sm text-muted-foreground"
      >
        <div v-if="state.phase === 'loading'" class="flex flex-col items-center gap-2">
          <LoaderCircle class="size-6 animate-spin text-icon-muted" aria-hidden="true" />
          <span>Drawing the certificate…</span>
        </div>
        <div v-else class="flex max-w-xs flex-col items-center gap-2">
          <ImageOff class="size-6 text-icon-muted" aria-hidden="true" />
          <span>{{ message ?? MESSAGES.not_published }}</span>
        </div>
      </div>
    </div>
    <figcaption class="text-[13px] text-muted-foreground">
      Redrawn from the signed details and the issuer’s published design.
    </figcaption>
  </figure>
</template>
