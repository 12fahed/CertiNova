<script setup lang="ts">
import { computed, useId } from 'vue'
import { Info, KeyRound } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import type { IssuerKey } from '@/composables/issue/useIssuerKey.ts'
import { BLOCK_COPY } from '@/lib/signing/block-copy.ts'
import type { VerifiableBlock } from '@/lib/signing/gate.ts'

/** Who signs, the end date, the verify page image, and whether the QR code hides names. */
const props = defineProps<{
  /** Set when the batch is verifiable. */
  signedBy: IssuerKey['signedBy'] | null
  /** Why certificates are plain; null when they are verifiable. */
  block?: VerifiableBlock | null
  /** Ask "I may share these fonts" (the image is on and uploaded fonts are used). */
  needsFontTick?: boolean
  endDateError: string | null
  min: string
  disabled?: boolean
}>()
const emit = defineEmits<{ copyToTeam: [] }>()
const endsOn = defineModel<boolean>('endsOn', { required: true })
const endDate = defineModel<string>('endDate', { required: true })
const showImage = defineModel<boolean>('showImage', { required: true })
const fontsShared = defineModel<boolean>('fontsShared', { default: false })
const hideNames = defineModel<boolean>('hideNames', { default: false })
const id = useId()
const copy = computed(() => (props.block ? BLOCK_COPY[props.block] : null))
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
    <div v-else class="flex gap-3 px-3.5 py-3 text-sm text-ink-soft" data-testid="plain-note">
      <Info class="mt-0.5 size-4.5 shrink-0 text-info" aria-hidden="true" />
      <div class="flex flex-col items-start gap-2">
        <p>
          These are plain certificates without a verify link.
          <template v-if="copy?.text">{{ copy.text }}</template>
        </p>
        <Button
          v-if="copy?.action?.kind === 'copy-to-team'"
          variant="outline"
          size="sm"
          @click="emit('copyToTeam')"
        >
          {{ copy.action.label }}
        </Button>
        <Button v-else-if="copy?.action?.kind === 'setup'" variant="outline" size="sm" as-child>
          <RouterLink to="/signing">{{ copy.action.label }}</RouterLink>
        </Button>
      </div>
    </div>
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
    <div v-if="signedBy" class="flex flex-col gap-2 border-t border-hairline px-3.5 py-3 text-sm">
      <label class="flex items-center gap-3">
        <input
          v-model="showImage"
          type="checkbox"
          class="size-4.5 accent-action"
          :disabled="disabled"
          :aria-describedby="`${id}-image`"
        />
        <span class="flex-1">Show the certificate image on the verify page</span>
      </label>
      <p :id="`${id}-image`" class="pl-7.5 text-[13px] text-muted-foreground">
        The design, its images and fonts are published to the CertiNova directory. Photos and names
        are not.
      </p>
      <label v-if="showImage && needsFontTick" class="flex items-start gap-3 pl-7.5">
        <input
          v-model="fontsShared"
          type="checkbox"
          class="mt-0.5 size-4.5 accent-action"
          :disabled="disabled"
        />
        <span>I may share the uploaded fonts this design uses (their licence allows it).</span>
      </label>
    </div>
    <div v-if="signedBy" class="flex flex-col gap-2 border-t border-hairline px-3.5 py-3 text-sm">
      <label class="flex items-center gap-3">
        <input
          v-model="hideNames"
          type="checkbox"
          class="size-4.5 accent-action"
          :disabled="disabled"
          :aria-describedby="`${id}-names`"
        />
        <span class="flex-1">Hide names in the QR code</span>
      </label>
      <p :id="`${id}-names`" class="pl-7.5 text-[13px] text-muted-foreground">
        The certificate still shows the name. The verify page shows it only to someone who types it.
      </p>
    </div>
  </div>
</template>
