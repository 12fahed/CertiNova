<script setup lang="ts">
import { computed, type Component } from 'vue'
import {
  CloudOff,
  FlaskConical,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestionMark,
  ShieldX,
} from '@lucide/vue'
import type { VerdictCopy } from '@/lib/copy.ts'
import type { VerdictStatus } from '@/lib/verdict.ts'
import { TONE_CLASSES } from './tones.ts'
import UiButton from './ui/UiButton.vue'

const props = defineProps<{
  /** Null while checking. */
  status: VerdictStatus | null
  copy: VerdictCopy | null
  /** Technical code, shown in a disclosure. */
  code?: string | null
}>()
defineEmits<{ retry: [] }>()

const ICONS: Record<VerdictStatus, Component> = {
  verified: ShieldCheck,
  unconfirmed: ShieldAlert,
  expired: ShieldAlert,
  revoked: ShieldX,
  untrusted: ShieldX,
  key_reported: ShieldAlert,
  not_registered: ShieldQuestionMark,
  invalid: ShieldX,
  sample: FlaskConical,
  unavailable: CloudOff,
}

const tone = computed(() => TONE_CLASSES[props.copy?.tone ?? 'neutral'])
const icon = computed(() => (props.status ? ICONS[props.status] : LoaderCircle))
</script>

<template>
  <div
    :class="['rounded-2xl border p-5 sm:p-6', tone.card]"
    :data-status="status ?? 'checking'"
    data-testid="status-card"
  >
    <div class="flex items-start gap-4">
      <component
        :is="icon"
        :class="['mt-0.5 size-7 shrink-0', tone.icon, !status && 'animate-spin']"
        aria-hidden="true"
      />
      <div class="min-w-0 flex-1" aria-live="polite">
        <h1
          id="result-heading"
          tabindex="-1"
          class="font-serif text-2xl leading-tight font-semibold outline-none sm:text-[1.75rem]"
        >
          {{ copy?.title ?? 'Checking the certificate…' }}
        </h1>
        <p v-if="copy" class="mt-2 text-[15px] text-ink-soft">{{ copy.body }}</p>
        <p v-if="copy?.note" class="mt-2 text-[15px] font-medium text-foreground">
          {{ copy.note }}
        </p>
        <slot />
      </div>
    </div>
    <div v-if="copy?.retry || code" class="mt-4 flex flex-wrap items-center gap-3 pl-11">
      <UiButton v-if="copy?.retry" variant="outline" size="sm" @click="$emit('retry')">
        <RefreshCw aria-hidden="true" />
        Try again
      </UiButton>
      <details v-if="code" class="text-sm text-ink-soft">
        <summary class="cursor-pointer rounded">Technical details</summary>
        <p class="mt-1">
          Error code <code class="font-mono text-foreground">{{ code }}</code>
        </p>
      </details>
    </div>
  </div>
</template>
