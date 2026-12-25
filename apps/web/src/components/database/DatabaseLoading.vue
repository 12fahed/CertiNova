<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import AppLogo from '@/components/layout/AppLogo.vue'

/** Shown while the database opens. With `failure`, says what went wrong instead. */
withDefaults(defineProps<{ message?: string; failure?: string | null }>(), {
  message: 'Opening your projects…',
  failure: null,
})
</script>

<template>
  <main class="flex min-h-svh flex-col items-center justify-center gap-6 px-6">
    <AppLogo />
    <p v-if="failure" class="max-w-md text-center text-sm text-bad" role="alert">
      Your projects could not be opened. {{ failure }} Reload the page to try again.
    </p>
    <p v-else class="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {{ message }}
    </p>
  </main>
</template>
