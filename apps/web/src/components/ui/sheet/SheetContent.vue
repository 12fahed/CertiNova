<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  useForwardPropsEmits,
  type DialogContentEmits,
  type DialogContentProps,
} from 'reka-ui'
import { X } from '@lucide/vue'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

// The root is a portal, so attributes go to the content element.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<DialogContentProps & { side?: 'left' | 'right'; class?: HTMLAttributes['class'] }>(),
  { side: 'left', class: undefined },
)
const emits = defineEmits<DialogContentEmits>()

const delegatedProps = computed(() => {
  const { side: _side, ...rest } = props
  return withoutClass(rest)
})
const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <DialogPortal>
    <DialogOverlay
      data-slot="sheet-overlay"
      class="fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
    />
    <DialogContent
      v-bind="{ ...forwarded, ...$attrs }"
      data-slot="sheet-content"
      :class="
        cn(
          'fixed inset-y-0 z-50 flex w-[min(20rem,85vw)] flex-col bg-sidebar shadow-xl data-[state=closed]:animate-out data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:duration-300',
          side === 'left'
            ? 'left-0 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left'
            : 'right-0 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right',
          props.class,
        )
      "
    >
      <slot />
      <DialogClose
        class="absolute top-3 right-3 grid size-10 place-items-center rounded-lg text-ink-soft hover:bg-sand"
      >
        <X class="size-4" aria-hidden="true" />
        <span class="sr-only">Close</span>
      </DialogClose>
    </DialogContent>
  </DialogPortal>
</template>
