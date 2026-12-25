<script setup lang="ts">
import { Info, LogIn } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip/index.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'

const capabilities = useCapabilities()
const emit = defineEmits<{ 'sign-in': [] }>()

// Sign-in arrives in P7; until then the entry is shown but disabled.
const signInReady = false
</script>

<template>
  <div class="flex flex-col gap-2.5 border-t border-hairline px-2.5 pt-3">
    <template v-if="capabilities.signIn && !capabilities.signedIn">
      <p class="text-xs text-muted-foreground">
        Your work stays on this device. Sign in to work with a team and issue verifiable
        certificates.
      </p>
      <Tooltip v-if="!signInReady">
        <TooltipTrigger as-child>
          <span tabindex="0" class="rounded-lg">
            <Button variant="outline" class="w-full" disabled>
              <LogIn aria-hidden="true" />
              Sign in for teams
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">Sign-in is coming soon</TooltipContent>
      </Tooltip>
      <Button v-else variant="outline" class="w-full" @click="emit('sign-in')">
        <LogIn aria-hidden="true" />
        Sign in for teams
      </Button>
    </template>
    <p
      v-else-if="!capabilities.verifiableCertificates"
      class="flex gap-2 rounded-lg bg-info-soft p-2.5 text-xs text-info"
    >
      <Info class="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>
        Certificates made here can't be verified. Use the CertiNova website for verifiable
        certificates.
      </span>
    </p>
  </div>
</template>
