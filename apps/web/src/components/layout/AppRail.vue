<script setup lang="ts">
import { useRoute } from 'vue-router'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { cn } from '@/lib/utils.ts'
import AppLogo from './AppLogo.vue'
import { useNavItems, type NavItem } from './nav-items.ts'

const route = useRoute()
const items = useNavItems()

function isActive(item: NavItem): boolean {
  return item.exact ? route.path === item.to : route.path.startsWith(item.to)
}
</script>

<template>
  <nav aria-label="Main" class="flex h-full flex-col items-center gap-2 py-4">
    <RouterLink to="/" aria-label="CertiNova home" class="mb-3 rounded-lg p-1">
      <AppLogo :with-name="false" :size="26" />
    </RouterLink>
    <Tooltip v-for="item in items" :key="item.to">
      <TooltipTrigger as-child>
        <RouterLink
          :to="item.to"
          :aria-label="item.label"
          :aria-current="isActive(item) ? 'page' : undefined"
          :class="
            cn(
              'grid size-11 place-items-center rounded-[10px] text-ink-soft hover:bg-sidebar-active hover:text-foreground',
              isActive(item) && 'bg-sidebar-active text-foreground ring-1 ring-input ring-inset',
            )
          "
        >
          <component :is="item.icon" class="size-5" :stroke-width="1.75" aria-hidden="true" />
        </RouterLink>
      </TooltipTrigger>
      <TooltipContent side="right">{{ item.label }}</TooltipContent>
    </Tooltip>
  </nav>
</template>
