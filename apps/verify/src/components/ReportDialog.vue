<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { DirectoryError, LIMITS, type ReportReason } from '@certinova/directory-client'
import { useServices } from '@/composables/services.ts'
import { REPORT_OPTIONS } from '@/lib/report.ts'
import UiButton from './ui/UiButton.vue'
import UiDialog from './ui/UiDialog.vue'

const props = defineProps<{ keyId: string }>()
const open = defineModel<boolean>('open', { required: true })

const { directory } = useServices()
const id = useId()
const reason = ref<ReportReason | null>(null)
const message = ref('')
const phase = ref<'editing' | 'sending' | 'sent'>('editing')
const problem = ref<string | null>(null)
const remaining = computed(() => LIMITS.reportMessageLength - message.value.length)

async function send(): Promise<void> {
  if (!reason.value || !directory || phase.value === 'sending') return
  phase.value = 'sending'
  problem.value = null
  try {
    const text = message.value.trim()
    await directory.report({
      keyId: props.keyId,
      reason: reason.value,
      ...(text ? { message: text } : {}),
    })
    phase.value = 'sent'
  } catch (error) {
    phase.value = 'editing'
    problem.value = reportProblem(error)
  }
}

function reportProblem(error: unknown): string {
  if (!(error instanceof DirectoryError) || error.status === 0) {
    return 'The report could not be sent. Check your connection and try again.'
  }
  if (error.code === 'report_limit') return 'You have sent the most reports allowed for today.'
  if (error.status === 429) {
    const wait = error.retryAfter ? `${error.retryAfter} seconds` : 'a minute'
    return `Too many reports from this network. Try again in ${wait}.`
  }
  if (error.code === 'report_target_not_found') return 'This issuer is no longer in the directory.'
  return 'The report could not be sent. Try again later.'
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    title="Report this issuer"
    description="Tell us if this issuer seems fake or misused. We review every report. We don’t send the certificate details."
  >
    <div v-if="phase === 'sent'" class="flex flex-col gap-4">
      <p role="status" class="text-[15px]">Thank you. We’ll review this issuer.</p>
      <UiButton class="self-end" @click="open = false">Done</UiButton>
    </div>
    <form v-else class="flex flex-col gap-4" @submit.prevent="send">
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-2 text-sm font-medium">What’s wrong?</legend>
        <label
          v-for="option in REPORT_OPTIONS"
          :key="option.value"
          class="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm has-checked:border-foreground has-checked:bg-sand"
        >
          <input
            v-model="reason"
            type="radio"
            name="reason"
            :value="option.value"
            class="size-4 accent-[var(--primary)]"
          />
          {{ option.label }}
        </label>
      </fieldset>
      <div class="flex flex-col gap-1.5">
        <label :for="`${id}-message`" class="text-sm font-medium">
          More details <span class="font-normal text-muted-foreground">(optional)</span>
        </label>
        <textarea
          :id="`${id}-message`"
          v-model="message"
          rows="3"
          :maxlength="LIMITS.reportMessageLength"
          :aria-describedby="`${id}-count`"
          class="w-full rounded-lg border border-input bg-surface px-3 py-2 text-sm placeholder:text-muted-foreground"
          placeholder="Don’t include personal details."
        />
        <p :id="`${id}-count`" class="text-xs text-muted-foreground">
          {{ remaining }} characters left
        </p>
      </div>
      <p v-if="problem" role="alert" class="text-sm font-medium text-bad">{{ problem }}</p>
      <p v-if="!directory" role="alert" class="text-sm text-bad">
        Reports can’t be sent from this page.
      </p>
      <div class="flex justify-end gap-2">
        <UiButton variant="ghost" @click="open = false">Cancel</UiButton>
        <UiButton type="submit" :disabled="!reason || !directory || phase === 'sending'">
          {{ phase === 'sending' ? 'Sending…' : 'Send report' }}
        </UiButton>
      </div>
    </form>
  </UiDialog>
</template>
