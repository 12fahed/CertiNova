<script setup lang="ts">
import { computed, type HTMLAttributes } from 'vue'
import { DropdownMenuItem, useForwardProps, type DropdownMenuItemProps } from 'reka-ui'
import { cn } from '@/lib/utils.ts'
import { withoutClass } from '@/lib/props.ts'

const props = defineProps<DropdownMenuItemProps & { class?: HTMLAttributes['class'] }>()
const emits = defineEmits<{ select: [event: Event] }>()

const delegatedProps = computed(() => withoutClass(props))
const forwarded = useForwardProps(delegatedProps)
</script>

<template>
  <DropdownMenuItem
    data-slot="dropdown-menu-item"
    v-bind="forwarded"
    :class="
      cn(
        'relative flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-60 data-[highlighted]:bg-sand [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        props.class,
      )
    "
    @select="emits('select', $event)"
  >
    <slot />
  </DropdownMenuItem>
</template>
