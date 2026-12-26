<script setup lang="ts">
import { computed } from 'vue'
import { Info, TriangleAlert } from '@lucide/vue'
import type { Element } from '@certinova/render'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { elementNotices, type Notice } from '@/lib/studio/warnings.ts'

/**
 * Overflow and font warnings for the selected element from the latest preview layout, then any
 * notices stage C adds through `studio.extraNotices` (the all-rows scan).
 */
const props = defineProps<{ element: Element }>()
const studio = useStudio()

const notices = computed<Notice[]>(() => [
  ...elementNotices(studio.report.value, props.element, { fontName: studio.fontName }),
  ...(studio.extraNotices.value.get(props.element.id) ?? []),
])
</script>

<template>
  <ul
    v-if="notices.length > 0"
    class="flex flex-col gap-2"
    data-testid="element-notices"
    aria-live="polite"
  >
    <li
      v-for="notice in notices"
      :key="notice.id"
      class="flex gap-2.5 rounded-[10px] p-3 text-[13px] leading-[1.45]"
      :class="notice.tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-info-soft text-info'"
    >
      <TriangleAlert
        v-if="notice.tone === 'warn'"
        class="mt-0.5 size-4 shrink-0"
        aria-hidden="true"
      />
      <Info v-else class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        {{ notice.text
        }}<template v-if="notice.action"
          >.
          <button
            type="button"
            class="font-semibold underline underline-offset-2"
            @click="notice.action.run()"
          >
            {{ notice.action.label }}
          </button>
        </template>
      </span>
    </li>
  </ul>
</template>
