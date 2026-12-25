<script setup lang="ts">
import { Menu } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet/index.ts'
import AppLogo from './AppLogo.vue'

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <div
    class="sticky top-0 z-30 flex items-center gap-2 border-b border-hairline bg-sidebar px-3 py-2 md:hidden"
  >
    <Sheet v-model:open="open">
      <SheetTrigger as-child>
        <Button variant="ghost" size="icon" aria-label="Open menu">
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" :aria-describedby="undefined">
        <SheetTitle class="sr-only">Menu</SheetTitle>
        <slot name="menu" />
      </SheetContent>
    </Sheet>
    <RouterLink to="/" aria-label="CertiNova home" class="rounded-lg px-1">
      <AppLogo />
    </RouterLink>
    <div class="ml-auto flex items-center gap-1">
      <slot name="actions" />
    </div>
  </div>
</template>
