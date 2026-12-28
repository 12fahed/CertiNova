<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useToast } from '@/composables/useToast.ts'

const { toast, dismiss, hold, release } = useToast()

// Escape puts it away, so it never has to cover the focused control (WCAG 2.4.11).
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && toast.value) dismiss()
}
onMounted(() => document.addEventListener('keydown', onKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-3 top-3 z-50 flex justify-center"
    role="status"
    aria-live="polite"
  >
    <p
      v-if="toast"
      :key="toast.id"
      class="pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border bg-surface p-4 text-sm shadow-lg"
      data-testid="toast"
      @mouseenter="hold"
      @mouseleave="release"
      @focusin="hold"
      @focusout="release"
    >
      <span class="flex-1">{{ toast.message }}</span>
      <Button
        variant="ghost"
        size="icon-sm"
        class="-my-1.5 shrink-0"
        aria-label="Dismiss"
        @click="dismiss()"
      >
        <X class="size-4" aria-hidden="true" />
      </Button>
    </p>
  </div>
</template>
