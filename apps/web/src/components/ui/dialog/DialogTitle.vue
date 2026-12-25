<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { DialogTitle, type DialogTitleProps } from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

const props = defineProps<DialogTitleProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = computed(() => withoutClass(props))
</script>

<template>
  <DialogTitle
    data-slot="dialog-title"
    v-bind="delegatedProps"
    :class="cn('font-serif text-[22px] leading-tight font-medium', props.class)"
  >
    <slot />
  </DialogTitle>
</template>
