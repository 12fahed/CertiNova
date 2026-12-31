<script setup lang="ts">
import AppLogo from '@/components/layout/AppLogo.vue'
</script>

<template>
  <div class="flex min-h-svh flex-col items-center gap-8 bg-background px-4 py-10">
    <RouterLink to="/" class="rounded-lg px-2 py-1" aria-label="CertiNova home">
      <AppLogo />
    </RouterLink>
    <main id="main" tabindex="-1" class="flex w-full max-w-[420px] flex-col outline-none">
      <RouterView />
    </main>
  </div>
</template>
