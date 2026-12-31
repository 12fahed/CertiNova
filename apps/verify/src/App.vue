<script setup lang="ts">
import { nextTick, watch } from 'vue'
import AppHeader from '@/components/AppHeader.vue'
import CheckSection from '@/components/CheckSection.vue'
import ResultView from '@/components/ResultView.vue'
import { useServices } from '@/composables/services.ts'
import { useVerification } from '@/composables/useVerification.ts'

const services = useServices()
const verification = useVerification({ check: (fragment) => services.check(fragment) })
const state = verification.state

// After a check, move focus to the result so screen readers and keyboards land on it.
watch(
  () => state.value.phase,
  async (phase, before) => {
    if (phase !== 'done' || before === undefined) return
    await nextTick()
    document.getElementById('result-heading')?.focus({ preventScroll: false })
  },
)

// Smooth scrolling only when the system doesn't ask for less motion.
const scrolling = (): 'auto' | 'smooth' =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

function openLink(fragment: string): void {
  verification.open(fragment)
  window.scrollTo({ top: 0, behavior: scrolling() })
}

function checkAnother(): void {
  const section = document.getElementById('check')
  section?.scrollIntoView({ behavior: scrolling(), block: 'start' })
  section?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <a
      href="#main"
      class="sr-only rounded-lg bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      @click.prevent="checkAnother"
    >
      Skip to the check
    </a>
    <AppHeader :show-check-another="state.phase !== 'idle'" @check-another="checkAnother" />
    <main id="main" class="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <template v-if="state.phase === 'idle'">
        <div class="max-w-2xl">
          <h1 class="font-serif text-3xl font-semibold sm:text-4xl">Check a certificate</h1>
          <p class="mt-3 text-[17px] text-ink-soft">
            Every CertiNova certificate carries a QR code with details signed by its issuer. Scan
            it, upload the certificate, or paste its link to see whether it is genuine.
          </p>
          <p class="mt-2 text-sm text-muted-foreground">
            The check runs in your browser. The certificate’s details never leave this page.
          </p>
        </div>
        <div class="mt-8">
          <CheckSection prominent @link="openLink" />
        </div>
      </template>
      <template v-else>
        <ResultView :key="state.fragment" :state="state" @retry="verification.retry()" />
        <div class="mt-12 border-t border-hairline pt-8">
          <CheckSection @link="openLink" />
        </div>
      </template>
    </main>
    <footer class="border-t border-hairline">
      <p class="mx-auto w-full max-w-6xl px-4 py-5 text-[13px] text-muted-foreground sm:px-6">
        CertiNova checks the issuer’s signature on this device. The CertiNova directory is asked
        only for the issuer’s key, its revocation list and the published design.
      </p>
    </footer>
  </div>
</template>
