<script setup lang="ts">
import { useId } from 'vue'
import { Info, KeyRound } from '@lucide/vue'
import type { IssuerKey } from '@/composables/issue/useIssuerKey.ts'

/** Who signs, the end date, and whether the verify page shows the certificate image. */
defineProps<{
  /** Set when the batch is verifiable. */
  signedBy: IssuerKey['signedBy'] | null
  /** Offer sign-in for verifiable certificates (web). */
  signIn: boolean
  endDateError: string | null
  min: string
  disabled?: boolean
}>()
const endsOn = defineModel<boolean>('endsOn', { required: true })
const endDate = defineModel<string>('endDate', { required: true })
const showImage = defineModel<boolean>('showImage', { required: true })
const id = useId()
</script>

<template>
  <div class="flex flex-col rounded-[10px] border border-hairline">
    <div v-if="signedBy" class="flex items-center gap-3 px-3.5 py-3 text-sm">
      <KeyRound class="size-4.5 shrink-0 text-good" aria-hidden="true" />
      <span class="flex-1">
        Signed by <strong class="font-semibold">{{ signedBy.name }}</strong>
        <template v-if="signedBy.organisation"> for {{ signedBy.organisation }}</template>
      </span>
      <span
        v-if="signedBy.domain"
        class="rounded-full bg-good-soft px-2 py-0.5 text-[11px] font-semibold text-good"
      >
        {{ signedBy.domain }}
      </span>
    </div>
    <p v-else class="flex gap-3 px-3.5 py-3 text-sm text-ink-soft">
      <Info class="mt-0.5 size-4.5 shrink-0 text-info" aria-hidden="true" />
      <span>
        These are plain certificates without a verify link.
        <template v-if="signIn">Sign in to issue verifiable certificates.</template>
      </span>
    </p>
    <div class="flex flex-col gap-2 border-t border-hairline px-3.5 py-3 text-sm">
      <div class="flex flex-wrap items-center gap-3">
        <label class="flex flex-1 items-center gap-3">
          <input
            v-model="endsOn"
            type="checkbox"
            class="size-4.5 accent-action"
            :disabled="disabled"
          />
          Ends on a date
        </label>
        <template v-if="endsOn">
          <label :for="`${id}-date`" class="sr-only">End date</label>
          <input
            :id="`${id}-date`"
            v-model="endDate"
            type="date"
            :min="min"
            :disabled="disabled"
            :aria-invalid="endDateError ? 'true' : undefined"
            :aria-describedby="endDateError ? `${id}-error` : undefined"
            class="h-9 rounded-lg border border-input bg-surface px-2 text-sm aria-invalid:border-bad"
          />
        </template>
        <span v-else class="text-[13px] text-muted-foreground">No end date</span>
      </div>
      <p
        v-if="endsOn && endDateError"
        :id="`${id}-error`"
        class="text-[13px] text-bad"
        role="alert"
      >
        {{ endDateError }}
      </p>
    </div>
    <label
      v-if="signedBy"
      class="flex items-center gap-3 border-t border-hairline px-3.5 py-3 text-sm"
    >
      <input
        v-model="showImage"
        type="checkbox"
        class="size-4.5 accent-action"
        :disabled="disabled"
      />
      <span class="flex-1">Show the certificate image on the verify page</span>
    </label>
  </div>
</template>
