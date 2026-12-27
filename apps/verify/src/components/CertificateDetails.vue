<script setup lang="ts">
import { computed } from 'vue'
import { BadgeCheck } from '@lucide/vue'
import type { PublicKeyInfo } from '@certinova/directory-client'
import type { CertificateRecord } from '@certinova/record'
import { formatDay } from '@/lib/days.ts'
import { detailRows } from '@/lib/details.ts'

const props = defineProps<{
  record: CertificateRecord
  keyId: string
  issuer: PublicKeyInfo['issuer'] | null
  labels: Readonly<Record<string, string>> | null
  /** The directory could not be asked, so a missing issuer means nothing yet. */
  issuerUnchecked?: boolean
}>()

const rows = computed(() =>
  detailRows({
    record: props.record,
    keyId: props.keyId,
    labels: props.labels,
    day: (value) => formatDay(value),
  }),
)
</script>

<template>
  <dl class="divide-y divide-hairline text-sm" data-testid="details">
    <div
      v-for="row in rows.before"
      :key="`b-${row.label}`"
      class="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4"
    >
      <dt class="text-muted-foreground">{{ row.label }}</dt>
      <dd class="font-medium break-words">{{ row.value }}</dd>
    </div>
    <div class="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt class="text-muted-foreground">Issued by</dt>
      <dd class="flex flex-wrap items-center gap-2">
        <span v-if="issuer" class="font-medium break-words">{{ issuer.name }}</span>
        <span v-else class="text-muted-foreground">{{
          issuerUnchecked ? 'Not checked yet' : 'Not in the CertiNova directory'
        }}</span>
        <span
          v-for="domain in issuer?.domains ?? []"
          :key="domain"
          class="inline-flex items-center gap-1 rounded-full bg-good-soft px-2 py-0.5 text-xs font-semibold text-good"
          :title="`The issuer proved it controls ${domain}`"
        >
          <BadgeCheck class="size-3" aria-hidden="true" />
          {{ domain }}
          <span class="sr-only">(verified domain)</span>
        </span>
      </dd>
    </div>
    <div
      v-for="row in rows.after"
      :key="`a-${row.label}`"
      class="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4"
    >
      <dt class="text-muted-foreground">{{ row.label }}</dt>
      <dd :class="['break-words', row.kind === 'mono' ? 'font-mono text-[13px]' : 'font-medium']">
        <span :title="row.title">{{ row.value }}</span>
      </dd>
    </div>
  </dl>
</template>
