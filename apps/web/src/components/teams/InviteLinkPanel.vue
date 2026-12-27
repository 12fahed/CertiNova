<script setup lang="ts">
import { nextTick, onMounted, ref, useId } from 'vue'
import { Check, Copy } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'

/** The new invite link, shown once. The server keeps only its hash. */
const props = defineProps<{ link: string; role: string }>()
const emit = defineEmits<{ done: [] }>()
const id = useId()
const field = ref<HTMLElement | null>(null)
const copied = ref(false)

onMounted(async () => {
  await nextTick()
  const input = field.value?.querySelector('input')
  input?.focus()
  input?.select()
})

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.link)
    copied.value = true
  } catch {
    field.value?.querySelector('input')?.select()
  }
}
</script>

<template>
  <div class="flex flex-col gap-3 rounded-xl border border-brand bg-brand-soft/40 p-4">
    <label :for="id" class="text-sm font-medium">Invite link for one {{ role }}</label>
    <div ref="field" class="flex gap-2">
      <Input :id="id" :model-value="link" readonly class="font-mono text-xs" />
      <Button variant="outline" @click="copy">
        <component :is="copied ? Check : Copy" aria-hidden="true" />
        {{ copied ? 'Copied' : 'Copy' }}
      </Button>
    </div>
    <p class="text-xs text-muted-foreground">
      Copy it now: it’s shown only once. It works for one person, for 7 days. Send it however you
      like.
    </p>
    <p class="sr-only" role="status">{{ copied ? 'Link copied.' : '' }}</p>
    <Button variant="ghost" size="sm" class="self-start" @click="emit('done')">Done</Button>
  </div>
</template>
