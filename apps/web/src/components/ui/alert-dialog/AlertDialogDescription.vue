<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { AlertDialogDescription, type AlertDialogDescriptionProps } from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

const props = defineProps<AlertDialogDescriptionProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = computed(() => withoutClass(props))
</script>

<template>
  <AlertDialogDescription
    data-slot="alert-dialog-description"
    v-bind="delegatedProps"
    :class="cn('text-[15px] leading-relaxed text-ink-soft', props.class)"
  >
    <slot />
  </AlertDialogDescription>
</template>
