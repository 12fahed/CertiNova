<script setup lang="ts">
import type { Crumb } from '@/components/workspace/types.ts'

defineProps<{ crumbs: Crumb[] }>()
</script>

<template>
  <nav v-if="crumbs.length > 0" aria-label="Breadcrumb">
    <ol class="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
      <li v-for="(crumb, index) in crumbs" :key="index" class="flex items-center gap-2">
        <span v-if="index > 0" aria-hidden="true">/</span>
        <RouterLink
          v-if="crumb.to"
          :to="crumb.to"
          class="rounded-sm hover:text-foreground hover:underline"
        >
          {{ crumb.name }}
        </RouterLink>
        <span v-else aria-current="page" class="text-ink-soft">{{ crumb.name }}</span>
      </li>
    </ol>
  </nav>
</template>
