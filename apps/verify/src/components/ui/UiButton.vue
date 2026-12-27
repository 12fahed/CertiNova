<script setup lang="ts">
import { computed } from 'vue'
import { buttonClass, type ButtonSize, type ButtonVariant } from './button.ts'

const props = withDefaults(
  defineProps<{ variant?: ButtonVariant; size?: ButtonSize; as?: 'button' | 'a' }>(),
  { variant: 'default', size: 'default', as: 'button' },
)
const classes = computed(() => buttonClass(props.variant, props.size))
</script>

<template>
  <component :is="as" :class="classes" :type="as === 'button' ? 'button' : undefined">
    <slot />
  </component>
</template>
