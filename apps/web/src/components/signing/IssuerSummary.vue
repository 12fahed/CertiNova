<script setup lang="ts">
import type { TeamDomain } from '@certinova/directory-client'
import { BadgeCheck } from '@lucide/vue'
import { plural } from '@/lib/format.ts'

/** What editors and viewers see: who the team signs as. */
defineProps<{
  name: string
  domains: readonly TeamDomain[]
  activeKeys: number | null
}>()
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-2xl border bg-surface p-5"
    aria-labelledby="issuer-heading"
    data-testid="issuer-summary"
  >
    <h2 id="issuer-heading" class="font-serif text-xl font-medium">Issuer</h2>
    <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      <dt class="text-muted-foreground">Name</dt>
      <dd class="font-medium">{{ name }}</dd>
      <dt class="text-muted-foreground">Verified domains</dt>
      <dd>
        <template v-if="domains.some((d) => d.status === 'verified')">
          <span
            v-for="domain in domains.filter((d) => d.status === 'verified')"
            :key="domain.domain"
            class="mr-2 inline-flex items-center gap-1"
          >
            <BadgeCheck class="size-4 text-good" aria-hidden="true" />{{ domain.domain }}
          </span>
        </template>
        <template v-else>None</template>
      </dd>
      <dt class="text-muted-foreground">Signing keys</dt>
      <dd>{{ activeKeys === null ? '—' : `${plural(activeKeys, 'active key')}` }}</dd>
    </dl>
    <p class="text-sm text-ink-soft">
      Owners and admins set up signing and issue verifiable certificates.
    </p>
  </section>
</template>
