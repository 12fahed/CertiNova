<script setup lang="ts">
import { ref } from 'vue'
import { Check, Copy } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'

/** Copies a value; the label names what is copied for screen readers. */
const props = defineProps<{ value: string; label: string }>()
const copied = ref(false)

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <Button variant="outline" size="sm" :aria-label="`Copy ${label}`" @click="copy">
    <component :is="copied ? Check : Copy" aria-hidden="true" />
    {{ copied ? 'Copied' : 'Copy' }}
  </Button>
  <span class="sr-only" role="status">{{ copied ? `${label} copied.` : '' }}</span>
</template>
