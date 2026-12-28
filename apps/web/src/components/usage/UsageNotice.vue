<script setup lang="ts">
import { onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useUsage } from '@/composables/useUsage.ts'

/** First-run notice (ADR 019). Nothing is sent until it has been on screen once. */
const usage = useUsage()

watch(
  () => usage?.noticeVisible.value ?? false,
  (visible) => {
    if (visible) void usage?.noticeShown()
  },
  { immediate: true, flush: 'post' },
)

// While it shows, the page keeps room for it at the end, and focus scrolls clear of it, so it
// never hides the last controls or the focused one (main.css).
const notice = useTemplateRef<HTMLElement>('notice')
const SPACE = '--usage-notice-space'
let observer: ResizeObserver | null = null
function release(): void {
  observer?.disconnect()
  observer = null
  document.documentElement.style.removeProperty(SPACE)
}
watch(
  notice,
  (element) => {
    release()
    if (!element) return
    // 12px from the bottom edge, and 12px of air above it.
    const measure = () =>
      document.documentElement.style.setProperty(SPACE, `${element.offsetHeight + 24}px`)
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(element)
    }
  },
  { flush: 'post' },
)
onBeforeUnmount(release)
</script>

<template>
  <aside
    v-if="usage?.noticeVisible.value"
    ref="notice"
    aria-label="Usage notice"
    class="fixed inset-x-3 bottom-3 z-40 flex items-start gap-3 rounded-xl border bg-surface p-4 text-sm shadow-lg sm:right-4 sm:left-auto sm:max-w-md"
    data-testid="usage-notice"
  >
    <p class="flex-1">
      CertiNova counts certificates generated and app opens, anonymously.
      <RouterLink
        to="/your-data#what-we-count"
        class="font-medium text-brand-ink underline underline-offset-2"
      >
        What we collect
      </RouterLink>
    </p>
    <Button
      variant="ghost"
      size="icon-sm"
      class="-my-1.5 shrink-0"
      aria-label="Dismiss usage notice"
      @click="usage?.dismissNotice()"
    >
      <X class="size-4" aria-hidden="true" />
    </Button>
  </aside>
</template>
