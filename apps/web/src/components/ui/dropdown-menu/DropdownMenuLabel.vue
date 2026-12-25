<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { DropdownMenuLabel, type DropdownMenuLabelProps } from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

const props = defineProps<DropdownMenuLabelProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = computed(() => withoutClass(props))
</script>

<template>
  <DropdownMenuLabel
    data-slot="dropdown-menu-label"
    v-bind="delegatedProps"
    :class="
      cn(
        'px-2.5 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase',
        props.class,
      )
    "
  >
    <slot />
  </DropdownMenuLabel>
</template>
