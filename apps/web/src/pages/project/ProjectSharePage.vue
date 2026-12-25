<script setup lang="ts">
import { Download, Link2, QrCode } from '@lucide/vue'
import type { ProjectSummary } from '@/components/project/types.ts'
import { Button } from '@/components/ui/button/index.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'

defineProps<{ project: ProjectSummary }>()
const capabilities = useCapabilities()
</script>

<template>
  <div class="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4">
    <section class="flex flex-col gap-3 rounded-xl border bg-surface p-5">
      <Download class="size-5 text-ink-soft" aria-hidden="true" />
      <h2 class="text-xl font-medium">Files</h2>
      <p class="text-sm text-muted-foreground">
        Download each batch again as one PDF, a PDF per person, or PNG images. Files are drawn on
        this device; we never store them.
      </p>
      <Button variant="outline" class="self-start" disabled>Choose a batch</Button>
    </section>

    <section
      v-if="capabilities.verifiableCertificates"
      class="flex flex-col gap-3 rounded-xl border bg-surface p-5"
    >
      <Link2 class="size-5 text-ink-soft" aria-hidden="true" />
      <h2 class="text-xl font-medium">Verify links</h2>
      <p class="text-sm text-muted-foreground">
        Each certificate has a link anyone can open to check it. Copy the links for your mailing
        tool.
      </p>
      <Button variant="outline" class="self-start" disabled>Copy links</Button>
    </section>

    <section v-else class="flex flex-col gap-3 rounded-xl border border-dashed p-5">
      <QrCode class="size-5 text-ink-soft" aria-hidden="true" />
      <h2 class="text-xl font-medium">Plain certificates</h2>
      <p class="text-sm text-muted-foreground">
        These certificates have no verify link. A design can still hold a QR code with your own text
        or link.
        <template v-if="capabilities.signIn"
          >Sign in to issue certificates anyone can verify.</template
        >
      </p>
    </section>
  </div>
</template>
