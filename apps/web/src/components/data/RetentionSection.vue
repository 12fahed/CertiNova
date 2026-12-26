<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { MAX_RETENTION_DAYS } from '@certinova/storage'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { useQuery } from '@/database/query.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { plural } from '@/lib/format.ts'
import DataSection from './DataSection.vue'

const session = useSession()
const id = useId()
const saved = useQuery(
  () => session.workspaceId.value,
  (workspaceId) => session.db.local.retention.getDays(workspaceId),
  null,
)

const enabled = ref(false)
const days = ref<number | string>(90)
const message = ref<{ tone: 'good' | 'bad'; text: string } | null>(null)
const pending = ref(false)

watch(
  () => saved.data.value,
  (value) => {
    enabled.value = value !== null
    if (value !== null) days.value = value
  },
  { immediate: true },
)

const daysValue = computed(() => Number(days.value))
const invalid = computed(
  () =>
    enabled.value &&
    (!Number.isInteger(daysValue.value) ||
      daysValue.value < 1 ||
      daysValue.value > MAX_RETENTION_DAYS),
)

async function run<T>(work: () => Promise<T>, done: (result: T) => string): Promise<void> {
  pending.value = true
  message.value = null
  try {
    message.value = { tone: 'good', text: done(await work()) }
    session.invalidate()
  } catch (error) {
    message.value = { tone: 'bad', text: errorMessage(error) }
  } finally {
    pending.value = false
  }
}

function save(): Promise<void> | undefined {
  const workspaceId = session.workspaceId.value
  if (!workspaceId || invalid.value) return
  const value = enabled.value ? daysValue.value : null
  return run(
    () => session.db.local.retention.setDays(workspaceId, value),
    () =>
      value === null
        ? 'Saved. Recipients stay until you delete them.'
        : `Saved. Recipients are removed ${plural(value, 'day')} after their last change.`,
  )
}

function purgeNow(): Promise<void> {
  return run(
    () => session.db.local.retention.purge(),
    (result) => {
      const rows = result.recipientRows + result.batchRows
      if (rows === 0 && result.recipientPhotos === 0) return 'Nothing to remove yet.'
      const photos =
        result.recipientPhotos > 0 ? ` and ${plural(result.recipientPhotos, 'photo')}` : ''
      return `Removed ${plural(rows, 'recipient row')}${photos} from ${plural(result.recipientLists, 'list')} and ${plural(result.batches, 'batch', 'batches')}.`
    },
  )
}
</script>

<template>
  <DataSection title="Remove recipients after a while">
    <p class="text-sm text-muted-foreground">
      Names and details of recipients are removed from lists and issued batches after the time you
      choose. Designs and batch summaries stay.
    </p>
    <form class="flex flex-col gap-3" @submit.prevent="save">
      <fieldset class="flex flex-col gap-2 text-sm">
        <legend class="sr-only">Remove recipients</legend>
        <label class="flex items-center gap-2">
          <input v-model="enabled" type="radio" :value="false" name="retention" />
          Keep recipients until I delete them
        </label>
        <label class="flex items-center gap-2">
          <input v-model="enabled" type="radio" :value="true" name="retention" />
          Remove them after a number of days
        </label>
        <div class="flex items-center gap-2 pl-6">
          <label :for="id" :class="!enabled && 'opacity-50'">Days</label>
          <Input
            :id="id"
            v-model="days"
            type="number"
            min="1"
            :max="MAX_RETENTION_DAYS"
            step="1"
            inputmode="numeric"
            class="h-9 w-24"
            :disabled="!enabled"
            :aria-invalid="invalid ? 'true' : undefined"
          />
        </div>
      </fieldset>
      <p v-if="invalid" class="text-sm text-bad" role="alert">
        Choose a whole number of days from 1 to {{ MAX_RETENTION_DAYS }}.
      </p>
      <div class="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" :disabled="pending || invalid">Save</Button>
        <Button
          type="button"
          variant="ghost"
          :disabled="pending || saved.data.value === null"
          @click="purgeNow"
        >
          Run now
        </Button>
      </div>
    </form>
    <p
      v-if="message"
      :class="['text-sm', message.tone === 'good' ? 'text-good' : 'text-bad']"
      role="status"
    >
      {{ message.text }}
    </p>
  </DataSection>
</template>
