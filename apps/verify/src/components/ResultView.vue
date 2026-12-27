<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useServices } from '@/composables/services.ts'
import { useRedraw, type RedrawTarget } from '@/composables/useRedraw.ts'
import type { VerifyState } from '@/composables/useVerification.ts'
import { describeVerdict } from '@/lib/copy.ts'
import { formatDay } from '@/lib/days.ts'
import { linkedInAddUrl } from '@/lib/linkedin.ts'
import { isSignedByIssuer } from '@/lib/verdict.ts'
import { shortId } from '@certinova/record'
import CertificateDetails from './CertificateDetails.vue'
import CertificateFigure from './CertificateFigure.vue'
import NameCheck from './NameCheck.vue'
import ResultActions from './ResultActions.vue'
import StatusCard from './StatusCard.vue'

const props = defineProps<{ state: Exclude<VerifyState, { phase: 'idle' }> }>()
defineEmits<{ retry: [] }>()

const services = useServices()
const result = computed(() => (props.state.phase === 'done' ? props.state.result : null))
const verdict = computed(() => result.value?.verdict ?? null)
const copy = computed(() => verdict.value && describeVerdict(verdict.value, (d) => formatDay(d)))
const record = computed(() => result.value?.record ?? null)
const signed = computed(() => verdict.value !== null && isSignedByIssuer(verdict.value))

// Details of records whose signature could not be confirmed are shown, but marked as such.
const showDetails = computed(
  () => record.value !== null && verdict.value !== null && verdict.value.status !== 'invalid',
)
const unconfirmedDetails = computed(() => showDetails.value && !signed.value)

const recipientName = computed(() => {
  const recipient = record.value?.recipient
  return recipient?.kind === 'name' ? recipient.name : null
})
const shownName = ref<string | null>(null)
watch(record, () => (shownName.value = null))

const redrawTarget = computed<RedrawTarget | null>(() =>
  signed.value && record.value && props.state.phase === 'done'
    ? { record: record.value, url: props.state.url }
    : null,
)
const redraw = useRedraw(services, redrawTarget, shownName)

const issuer = computed(() => result.value?.key?.issuer ?? null)
const linkedIn = computed(() => {
  const current = record.value
  if (verdict.value?.status !== 'verified' || !current || !issuer.value) return null
  return linkedInAddUrl({
    name: current.project,
    organisation: issuer.value.name,
    issuedOn: current.issuedOn,
    expiresOn: current.expiresOn,
    url: props.state.url,
    certificateId: shortId(current.id),
  })
})
const altText = computed(() =>
  record.value ? `Certificate for ${record.value.project}, redrawn` : 'Certificate',
)
</script>

<template>
  <div
    :class="[
      'grid gap-8',
      signed && record?.designHash && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]',
    ]"
  >
    <div class="flex min-w-0 flex-col gap-6">
      <StatusCard
        :status="verdict?.status ?? null"
        :copy="copy"
        :code="verdict?.status === 'invalid' ? verdict.code : null"
        @retry="$emit('retry')"
      >
        <p v-if="showDetails && signed" class="mt-3 text-[15px]" data-testid="awarded-to">
          <template v-if="recipientName">
            Awarded to <strong class="font-semibold">{{ recipientName }}</strong>
          </template>
          <template v-else-if="shownName">
            Awarded to <strong class="font-semibold">{{ shownName }}</strong>
          </template>
          <template v-else>Awarded to a person whose name is hidden</template>
        </p>
      </StatusCard>

      <NameCheck
        v-if="signed && record && record.recipient.kind === 'hashed'"
        :record="record"
        @matched="shownName = $event"
      />

      <section v-if="showDetails && record && result?.keyId" aria-labelledby="details-heading">
        <h2 id="details-heading" class="sr-only">Certificate details</h2>
        <p v-if="unconfirmedDetails" class="mb-1 text-sm text-muted-foreground">
          These details come from the link and are not confirmed.
        </p>
        <p
          v-if="unconfirmedDetails && recipientName"
          class="text-sm text-muted-foreground"
          data-testid="unconfirmed-name"
        >
          Name in the link: <span class="text-foreground">{{ recipientName }}</span>
        </p>
        <CertificateDetails
          :record="record"
          :key-id="result.keyId"
          :issuer="issuer"
          :labels="redraw.labels.value"
          :issuer-unchecked="verdict?.status === 'unavailable'"
        />
      </section>

      <ResultActions
        v-if="state.phase === 'done'"
        :url="state.url"
        :linked-in-url="linkedIn"
        :report-key-id="result?.key ? result.keyId : null"
      />
    </div>

    <CertificateFigure
      v-if="signed && record?.designHash"
      :state="redraw.state.value"
      :alt="altText"
      class="lg:sticky lg:top-6 lg:self-start"
    />
  </div>
</template>
