<script setup lang="ts">
import { computed } from 'vue'
import type { TeamLimits, TeamUsage } from '@certinova/storage/supabase'
import { plural } from '@/lib/format.ts'
import { cn } from '@/lib/utils.ts'

/** Seats, storage and recipient rows against the team's limits. */
const props = defineProps<{ usage: TeamUsage; limits: TeamLimits }>()

const mib = (bytes: number) => {
  const value = bytes / 1_048_576
  return value < 10 && value > 0 ? value.toFixed(1) : String(Math.round(value))
}
const count = (n: number) => n.toLocaleString('en-US')

const meters = computed(() => {
  const { usage, limits } = props
  const seats = usage.members + usage.pendingInvites
  return [
    {
      label: 'Members',
      value: seats,
      max: limits.members,
      text: `${seats} of ${limits.members}`,
      note: usage.pendingInvites
        ? `${plural(usage.pendingInvites, 'pending invite')} ${usage.pendingInvites === 1 ? 'holds a seat' : 'hold seats'}`
        : null,
    },
    {
      label: 'Storage',
      value: usage.storageBytes,
      max: limits.storageBytes,
      text: `${mib(usage.storageBytes)} of ${mib(limits.storageBytes)} MB`,
      note: null,
    },
    {
      label: 'Recipient rows',
      value: usage.recipientRows,
      max: limits.recipientRows,
      text: `${count(usage.recipientRows)} of ${count(limits.recipientRows)}`,
      note: null,
    },
  ].map((meter) => ({ ...meter, ratio: Math.min(1, meter.max ? meter.value / meter.max : 0) }))
})
</script>

<template>
  <ul class="grid grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-3">
    <li
      v-for="meter in meters"
      :key="meter.label"
      class="flex flex-col gap-2 rounded-xl border bg-surface p-4"
    >
      <div class="flex justify-between gap-2 text-sm">
        <span class="font-medium">{{ meter.label }}</span>
        <span class="text-muted-foreground">{{ meter.text }}</span>
      </div>
      <div
        role="meter"
        :aria-label="meter.label"
        :aria-valuemin="0"
        :aria-valuemax="meter.max"
        :aria-valuenow="meter.value"
        :aria-valuetext="meter.text"
        class="h-1.5 overflow-hidden rounded-full bg-sidebar-active"
      >
        <div
          :class="cn('h-full rounded-full', meter.ratio >= 0.9 ? 'bg-bad' : 'bg-brand')"
          :style="{ width: `${meter.ratio * 100}%` }"
        />
      </div>
      <p v-if="meter.note" class="text-xs text-muted-foreground">{{ meter.note }}</p>
    </li>
  </ul>
</template>
