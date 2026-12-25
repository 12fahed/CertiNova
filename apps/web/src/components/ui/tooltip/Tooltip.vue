<script setup lang="ts">
import { computed } from 'vue'
import {
  TooltipRoot,
  useForwardPropsEmits,
  type TooltipRootEmits,
  type TooltipRootProps,
} from 'reka-ui'
import { defined } from '@/lib/props.ts'

defineOptions({ name: 'UiTooltip' })

const props = defineProps<TooltipRootProps>()
const emits = defineEmits<TooltipRootEmits>()
const forwarded = useForwardPropsEmits(
  computed(() => defined(props)),
  emits,
)
</script>

<template>
  <TooltipRoot data-slot="tooltip" v-bind="forwarded">
    <slot />
  </TooltipRoot>
</template>
