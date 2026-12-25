<script setup lang="ts">
import { ref } from 'vue'
import { Info } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'

/** Shell only: drawing and signing arrive in P4. Start shows how leaving a running batch is guarded. */
const capabilities = useCapabilities()
const running = ref(false)

function start(): void {
  running.value = true
}

function stop(): void {
  running.value = false
}

useLeaveGuard({ running, onCancelBatch: stop })
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 md:px-8">
    <section class="flex flex-col gap-4 rounded-2xl border bg-surface p-6">
      <h2 class="text-2xl font-normal">Issue a batch</h2>
      <p class="text-sm text-muted-foreground">
        Pick a design and a recipient list, then draw every certificate on this device. Nothing is
        issued or counted until the batch finishes.
      </p>
      <p
        v-if="!capabilities.verifiableCertificates"
        class="flex gap-2 rounded-lg bg-info-soft p-3 text-sm text-info"
      >
        <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          These are plain certificates without a verify link.
          <template v-if="capabilities.signIn">Sign in to issue verifiable certificates.</template>
        </span>
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <Button v-if="!running" variant="issue" @click="start">Issue certificates</Button>
        <template v-else>
          <span class="text-sm" role="status">Drawing certificates…</span>
          <Button variant="outline" @click="stop">Stop</Button>
        </template>
      </div>
    </section>
  </div>
</template>
