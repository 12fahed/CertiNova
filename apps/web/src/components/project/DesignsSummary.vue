<script setup lang="ts">
import { Lock, Plus } from '@lucide/vue'
import CertificateThumb from '@/components/common/CertificateThumb.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import type { DesignSummary } from './types.ts'

defineProps<{ designs: DesignSummary[]; projectId: string }>()
const emit = defineEmits<{ 'new-design': [] }>()
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" aria-labelledby="designs-heading">
    <SectionHeading variant="serif">
      <span id="designs-heading">Designs</span>
      <template #actions>
        <Button variant="ghost" size="sm" @click="emit('new-design')">
          <Plus aria-hidden="true" />
          New design
        </Button>
      </template>
    </SectionHeading>
    <p
      v-if="designs.length === 0"
      class="rounded-xl border border-dashed p-6 text-sm text-muted-foreground"
    >
      No designs yet. Start one to lay out your certificate.
    </p>
    <ul v-else class="grid grid-cols-[repeat(auto-fill,minmax(min(210px,100%),1fr))] gap-3.5">
      <li v-for="design in designs" :key="design.id" class="flex">
        <RouterLink
          :to="`/projects/${projectId}/design?d=${design.id}`"
          class="flex flex-1 flex-col overflow-hidden rounded-xl border bg-surface text-foreground hover:border-border-strong"
        >
          <CertificateThumb :kind="design.kind" :tone="design.tone" aspect="card" />
          <span class="flex flex-col gap-1.5 px-3.5 py-3">
            <span class="text-sm font-semibold">{{ design.name }}</span>
            <span class="text-xs text-muted-foreground">
              {{ design.version === null ? 'Not saved yet' : `Version ${design.version}` }}
              <template v-if="design.pageSize"> · {{ design.pageSize }}</template>
            </span>
            <Badge v-if="design.lockedBy" tone="info">
              <Lock aria-hidden="true" />
              {{ design.lockedBy }} is editing
            </Badge>
          </span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
