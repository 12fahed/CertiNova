<script setup lang="ts">
import { ScanQrCode } from '@lucide/vue'
import AppLogo from './AppLogo.vue'
import UiButton from './ui/UiButton.vue'

defineProps<{ showCheckAnother: boolean }>()
defineEmits<{ checkAnother: [] }>()
</script>

<template>
  <header class="border-b border-hairline bg-surface/80">
    <div class="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
      <a href="/" class="flex items-center gap-2 rounded-lg" aria-label="CertiNova Verify, home">
        <AppLogo :with-name="false" :size="28" />
        <span class="font-serif text-lg font-semibold">
          CertiNova <span class="text-muted-foreground">Verify</span>
        </span>
      </a>
      <UiButton v-if="showCheckAnother" variant="outline" size="sm" @click="$emit('checkAnother')">
        <ScanQrCode aria-hidden="true" />
        Check another
      </UiButton>
    </div>
  </header>
</template>
