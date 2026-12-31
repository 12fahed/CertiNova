<script setup lang="ts">
import { useTemplateRef, watch } from 'vue'
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useNoticeSpace } from '@/composables/useNoticeSpace.ts'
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

const notice = useTemplateRef<HTMLElement>('notice')
useNoticeSpace(notice, '--usage-notice-space')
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
