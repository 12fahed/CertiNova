<script setup lang="ts">
import { MailCheck } from '@lucide/vue'

/** After sign-up or a reset request: where the email went and what to do next. */
defineProps<{ email: string; action: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-3 py-2 text-center" role="status">
    <span class="grid size-12 place-items-center rounded-full bg-good-soft text-good">
      <MailCheck class="size-5" aria-hidden="true" />
    </span>
    <p class="text-[15px]">
      We sent an email to <strong class="font-semibold break-all">{{ email }}</strong>.
    </p>
    <p class="text-sm text-muted-foreground">
      Open the link in it to {{ action }}. It can take a minute to arrive; check your spam folder
      too.
    </p>
  </div>
</template>
