<script setup lang="ts">
import { computed } from 'vue'
import type { ThumbnailTone } from '@/components/workspace/types.ts'
import { cn } from '@/lib/utils.ts'
import { toneClasses } from './tones.ts'

const props = withDefaults(
  defineProps<{
    kind: string
    tone: ThumbnailTone
    /** A rendered preview. Without it a stylised certificate is drawn. */
    src?: string | undefined
    aspect?: 'wide' | 'card'
  }>(),
  { aspect: 'wide', src: undefined },
)

const tone = computed(() => toneClasses[props.tone])
</script>

<template>
  <div
    :class="
      cn(
        'grid place-items-center p-4',
        aspect === 'wide' ? 'aspect-video' : 'aspect-[1.6]',
        tone.backdrop,
      )
    "
    aria-hidden="true"
  >
    <img v-if="src" :src="src" alt="" class="max-h-full max-w-full rounded-sm shadow-md" />
    <div
      v-else
      :class="
        cn(
          'flex aspect-[1.414] w-4/5 flex-col items-center justify-center gap-1 rounded-[2px] border-[1.5px] bg-[#fdfbf6] text-[#141413] shadow-[0_6px_16px_-8px_rgba(20,20,19,0.3)]',
          tone.border,
        )
      "
    >
      <span class="font-serif text-[7px] tracking-[0.2em] text-[#8a6a3e] uppercase">{{
        kind
      }}</span>
      <span class="font-serif text-base italic">Recipient name</span>
      <span :class="cn('h-px w-2/5', tone.rule)" />
    </div>
  </div>
</template>
