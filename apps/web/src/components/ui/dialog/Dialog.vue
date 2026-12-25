<script setup lang="ts">
import { computed } from 'vue'
import {
  DialogRoot,
  useForwardPropsEmits,
  type DialogRootEmits,
  type DialogRootProps,
} from 'reka-ui'
import { defined } from '@/lib/props.ts'

defineOptions({ name: 'UiDialog' })

const props = defineProps<DialogRootProps>()
const emits = defineEmits<DialogRootEmits>()
const forwarded = useForwardPropsEmits(
  computed(() => defined(props)),
  emits,
)
</script>

<template>
  <DialogRoot data-slot="dialog" v-bind="forwarded">
    <slot />
  </DialogRoot>
</template>
