<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { TeamKey } from '@certinova/directory-client'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { dayToIso, formatDayNumber, isoToDay, todayNumber } from '@/lib/signing/days.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'

/** "Mark compromised from <date>": certificates signed on or after that day stop verifying. */
const props = defineProps<{
  target: TeamKey | null
  confirm: (keyId: string, fromDay: number) => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const id = useId()
const date = ref('')
const pending = ref(false)
const failure = ref<string | null>(null)

// The date can only move earlier, and never past today.
const latest = computed(() => {
  const today = todayNumber()
  const current = props.target?.compromisedFrom ?? null
  return current === null ? today : Math.min(today, current)
})
const day = computed(() => isoToDay(date.value))
const error = computed(() => {
  if (day.value === null) return 'Pick the first day that is not safe.'
  if (day.value > latest.value) {
    return props.target?.compromisedFrom != null
      ? `The date can only move earlier than ${formatDayNumber(props.target.compromisedFrom)}.`
      : 'The date can’t be after today.'
  }
  return null
})

watch(open, (isOpen) => {
  if (!isOpen) return
  date.value = dayToIso(latest.value)
  failure.value = null
})

async function submit(): Promise<void> {
  if (!props.target || day.value === null || error.value || pending.value) return
  pending.value = true
  failure.value = null
  try {
    await props.confirm(props.target.keyId, day.value)
    open.value = false
  } catch (cause) {
    failure.value = directoryMessage(cause)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <DialogHeader>
          <DialogTitle>Mark this key compromised?</DialogTitle>
          <DialogDescription>
            Certificates signed by “{{ target?.label }}” on or after the day you pick show as not
            valid on the verify page. Earlier ones stay valid. The key can’t sign again, and the
            date can only move earlier later.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-1.5">
          <label :for="id" class="text-sm font-medium">Compromised from (UTC day)</label>
          <input
            :id="id"
            v-model="date"
            type="date"
            :max="dayToIso(latest)"
            :aria-invalid="error ? 'true' : undefined"
            :aria-describedby="error ? `${id}-error` : undefined"
            class="h-10 rounded-lg border border-input bg-surface px-3 text-sm aria-invalid:border-bad"
          />
          <p v-if="error" :id="`${id}-error`" class="text-[13px] text-bad">{{ error }}</p>
        </div>
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" variant="destructive" :disabled="pending || error !== null">
            {{
              day === null ? 'Mark compromised' : `Mark compromised from ${formatDayNumber(day)}`
            }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
