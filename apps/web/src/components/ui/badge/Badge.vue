<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils.ts'
import { badgeVariants, type BadgeVariants } from './index.ts'

defineOptions({ name: 'UiBadge' })

const props = defineProps<{
  tone?: BadgeVariants['tone']
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <span data-slot="badge" :class="cn(badgeVariants({ tone }), props.class)">
    <slot />
  </span>
</template>
