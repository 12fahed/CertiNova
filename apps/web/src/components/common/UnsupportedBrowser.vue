<script setup lang="ts">
import { computed } from 'vue'
import { TriangleAlert } from '@lucide/vue'
import DiagnosticReport from '@/components/common/DiagnosticReport.vue'
import AppLogo from '@/components/layout/AppLogo.vue'
import { messageForReason, supportedBrowsers } from '@/lib/browser-support.ts'

const props = defineProps<{ reasons: readonly string[] }>()

const messages = computed(() => {
  const seen = new Set<string>()
  return props.reasons
    .map(messageForReason)
    .filter((message) => !seen.has(message.title) && seen.add(message.title))
})
const suggestBrowsers = computed(() => messages.value.some((m) => m.suggestBrowsers))
</script>

<template>
  <main class="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-8 px-6 py-16">
    <AppLogo />
    <section
      class="flex flex-col gap-5 rounded-2xl border bg-surface p-7"
      aria-labelledby="unsupported-title"
    >
      <span class="grid size-11 place-items-center rounded-full bg-warn-soft text-warn">
        <TriangleAlert class="size-5" aria-hidden="true" />
      </span>
      <h1 id="unsupported-title" class="text-3xl font-normal">
        {{ messages[0]?.title ?? 'CertiNova cannot start here' }}
      </h1>
      <ul class="flex flex-col gap-2 text-[15px] leading-relaxed text-ink-soft">
        <li v-for="message in messages" :key="message.title">{{ message.detail }}</li>
      </ul>
      <div v-if="suggestBrowsers" class="flex flex-col gap-2">
        <h2 class="font-sans text-sm font-semibold">CertiNova works in</h2>
        <ul class="flex flex-col gap-1 text-sm text-ink-soft">
          <li v-for="browser in supportedBrowsers" :key="browser">{{ browser }}</li>
        </ul>
      </div>
      <p class="text-sm text-muted-foreground">
        Your work never leaves your device, so CertiNova needs these browser features to keep it.
      </p>
      <div class="flex flex-wrap items-center gap-3 border-t border-hairline pt-4">
        <p class="flex-1 text-sm text-muted-foreground">
          Think your browser should work? Report it with this.
        </p>
        <DiagnosticReport size="sm" />
      </div>
    </section>
  </main>
</template>
