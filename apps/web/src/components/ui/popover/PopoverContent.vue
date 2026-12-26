<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import {
  PopoverContent,
  PopoverPortal,
  useForwardPropsEmits,
  type PopoverContentEmits,
  type PopoverContentProps,
} from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

// The root is a portal, so attributes go to the content element.
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<PopoverContentProps & { class?: HTMLAttributes['class'] }>(),
  { sideOffset: 6, class: undefined },
)
const emits = defineEmits<PopoverContentEmits>()

const delegatedProps = computed(() => withoutClass(props))
const forwarded = useForwardPropsEmits(delegatedProps, emits)
</script>

<template>
  <PopoverPortal>
    <PopoverContent
      v-bind="{ ...forwarded, ...$attrs }"
      data-slot="popover-content"
      :class="
        cn(
          'z-50 w-72 rounded-xl border bg-popover p-3 text-popover-foreground shadow-[0_12px_32px_-16px_rgba(20,20,19,0.35)] outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
          props.class,
        )
      "
    >
      <slot />
    </PopoverContent>
  </PopoverPortal>
</template>
