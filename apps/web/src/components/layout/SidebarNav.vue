<script setup lang="ts">
import { useRoute } from 'vue-router'
import { cn } from '@/lib/utils.ts'
import { useNavItems, type NavItem } from './nav-items.ts'

const route = useRoute()
const items = useNavItems()

function isActive(item: NavItem): boolean {
  return item.exact ? route.path === item.to : route.path.startsWith(item.to)
}
</script>

<template>
  <nav aria-label="Main">
    <ul class="flex flex-col gap-0.5 text-sm">
      <li v-for="item in items" :key="item.to">
        <RouterLink
          :to="item.to"
          :aria-current="isActive(item) ? 'page' : undefined"
          :class="
            cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-ink-soft hover:bg-sidebar-active hover:text-foreground',
              isActive(item) &&
                'bg-sidebar-active font-medium text-foreground ring-1 ring-input ring-inset',
            )
          "
        >
          <component :is="item.icon" class="size-[18px]" :stroke-width="1.75" aria-hidden="true" />
          {{ item.label }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
