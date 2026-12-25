<script setup lang="ts">
import { computed } from 'vue'
import CertificateThumb from '@/components/common/CertificateThumb.vue'
import { formatDay, plural } from '@/lib/format.ts'
import type { ProjectCardData } from './types.ts'

const props = defineProps<{ project: ProjectCardData }>()

const meta = computed(() => {
  const p = props.project
  const parts: string[] = []
  if (p.designCount !== undefined) parts.push(plural(p.designCount, 'design'))
  if (p.batchCount !== undefined) {
    parts.push(p.batchCount > 0 ? plural(p.batchCount, 'batch', 'batches') : 'no batches yet')
  }
  parts.push(`edited ${formatDay(p.updatedAt)}`)
  const text = parts.join(' · ')
  return text.charAt(0).toUpperCase() + text.slice(1)
})
</script>

<template>
  <RouterLink
    :to="`/projects/${project.id}`"
    class="group flex flex-col overflow-hidden rounded-[14px] border bg-surface text-foreground transition-colors hover:border-border-strong"
  >
    <CertificateThumb :kind="project.kind" :tone="project.tone" :src="project.thumbnailUrl" />
    <div class="flex flex-col gap-1 border-t border-hairline px-4 py-3.5">
      <span class="text-[15px] font-semibold group-hover:underline">{{ project.name }}</span>
      <span class="text-[13px] text-muted-foreground">{{ meta }}</span>
    </div>
  </RouterLink>
</template>
