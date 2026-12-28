<script setup lang="ts">
import { MapPinOff } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppLogo from '@/components/layout/AppLogo.vue'
import { Button } from '@/components/ui/button/index.ts'
</script>

<template>
  <main
    id="main"
    tabindex="-1"
    class="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-8 px-6 py-16 outline-none"
  >
    <RouterLink to="/" class="self-start rounded-lg" aria-label="CertiNova home">
      <AppLogo />
    </RouterLink>
    <EmptyState
      :icon="MapPinOff"
      title="Page not found"
      description="The link may be old, or the page has moved."
    >
      <Button as-child><RouterLink to="/">Go to your projects</RouterLink></Button>
    </EmptyState>
  </main>
</template>
