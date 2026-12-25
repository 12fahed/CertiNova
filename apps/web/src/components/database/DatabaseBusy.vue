<script setup lang="ts">
import { ref } from 'vue'
import { AppWindow } from '@lucide/vue'
import AppLogo from '@/components/layout/AppLogo.vue'
import { Button } from '@/components/ui/button/index.ts'

const props = defineProps<{
  /** `lock-lost`: this tab had the database until another tab took it. */
  cause: 'other-tab' | 'lock-lost'
  takeOver: () => Promise<void>
}>()

const pending = ref(false)

async function useHere(): Promise<void> {
  pending.value = true
  try {
    await props.takeOver()
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main class="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-8 px-6 py-16">
    <AppLogo />
    <section
      class="flex flex-col gap-4 rounded-2xl border bg-surface p-7"
      aria-labelledby="busy-title"
    >
      <span class="grid size-11 place-items-center rounded-full bg-info-soft text-info">
        <AppWindow class="size-5" aria-hidden="true" />
      </span>
      <h1 id="busy-title" class="text-3xl font-normal">CertiNova is open in another tab</h1>
      <p class="text-[15px] leading-relaxed text-ink-soft">
        <template v-if="cause === 'lock-lost'">
          You opened CertiNova in another tab or window, so this one stopped to keep your work safe.
        </template>
        <template v-else>Your projects can be open in one tab at a time.</template>
        Use it here instead, and the other tab will stop.
      </p>
      <Button class="self-start" :disabled="pending" @click="useHere">
        {{ pending ? 'Opening…' : 'Use here' }}
      </Button>
    </section>
  </main>
</template>
