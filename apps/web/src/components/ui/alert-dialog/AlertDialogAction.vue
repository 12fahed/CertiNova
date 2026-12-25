<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { AlertDialogAction, type AlertDialogActionProps } from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { buttonVariants, type ButtonVariants } from '@/components/ui/button/index.ts'
import { withoutClass } from '@/lib/props.ts'

const props = defineProps<
  AlertDialogActionProps & { variant?: ButtonVariants['variant']; class?: HTMLAttributes['class'] }
>()

const delegatedProps = computed(() => {
  const { variant: _variant, ...rest } = props
  return withoutClass(rest)
})
</script>

<template>
  <AlertDialogAction
    data-slot="alert-dialog-action"
    v-bind="delegatedProps"
    :class="cn(buttonVariants({ variant }), props.class)"
  >
    <slot />
  </AlertDialogAction>
</template>
