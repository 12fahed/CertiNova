<script setup lang="ts">
import { computed } from 'vue'
import {
  PopoverRoot,
  useForwardPropsEmits,
  type PopoverRootEmits,
  type PopoverRootProps,
} from 'reka-ui'
import { defined } from '@/lib/props.ts'

defineOptions({ name: 'UiPopover' })

const props = defineProps<PopoverRootProps>()
const emits = defineEmits<PopoverRootEmits>()
const forwarded = useForwardPropsEmits(
  computed(() => defined(props)),
  emits,
)
</script>

<template>
  <PopoverRoot data-slot="popover" v-bind="forwarded">
    <slot />
  </PopoverRoot>
</template>
