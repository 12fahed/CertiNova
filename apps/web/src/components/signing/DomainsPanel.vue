<script setup lang="ts">
import { ref, useId } from 'vue'
import { LIMITS, type TeamDomain } from '@certinova/directory-client'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Badge, type BadgeTone } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { formatDate } from '@/lib/format.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'
import CopyButton from './CopyButton.vue'

/** Verified domains: add one, publish its TXT record, check it, remove it. */
const props = defineProps<{
  domains: readonly TeamDomain[]
  canManage: boolean
  add: (domain: string) => Promise<void>
  check: (domain: string) => Promise<void>
  remove: (domain: string) => Promise<void>
}>()

const id = useId()
const draft = ref('')
const adding = ref(false)
const addError = ref<string | null>(null)
const checking = ref<string | null>(null)
const notes = ref<Record<string, { text: string; bad: boolean }>>({})
const removing = ref<string | null>(null)

const statusBadge: Record<TeamDomain['status'], { tone: BadgeTone; label: string }> = {
  pending: { tone: 'info', label: 'Waiting for the record' },
  verified: { tone: 'good', label: 'Verified' },
  failed: { tone: 'bad', label: 'Not found' },
}

async function addDomain(): Promise<void> {
  if (!draft.value.trim() || adding.value) return
  adding.value = true
  addError.value = null
  try {
    await props.add(draft.value)
    draft.value = ''
  } catch (error) {
    addError.value = directoryMessage(error)
  } finally {
    adding.value = false
  }
}

async function checkDomain(domain: string): Promise<void> {
  checking.value = domain
  try {
    await props.check(domain)
    const found = props.domains.find((item) => item.domain === domain)
    notes.value = {
      ...notes.value,
      [domain]:
        found?.status === 'verified'
          ? { text: `${domain} is verified.`, bad: false }
          : {
              text: `The record for ${domain} wasn’t found yet. DNS changes can take a while.`,
              bad: true,
            },
    }
  } catch (error) {
    notes.value = { ...notes.value, [domain]: { text: directoryMessage(error), bad: true } }
  } finally {
    checking.value = null
  }
}

async function confirmRemove(): Promise<void> {
  if (removing.value) await props.remove(removing.value)
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="domains-heading">
    <SectionHeading variant="serif">
      <span id="domains-heading">Verified domains</span>
    </SectionHeading>
    <p class="text-sm text-ink-soft">
      A verified domain shows beside the team name on the verify page, so people know the
      certificates come from you.
    </p>

    <form
      v-if="canManage"
      class="flex flex-col gap-2 sm:flex-row sm:items-end"
      @submit.prevent="addDomain"
    >
      <div class="flex flex-1 flex-col gap-1.5">
        <label :for="id" class="text-sm font-medium">Domain</label>
        <Input
          :id="id"
          v-model="draft"
          placeholder="example.edu"
          autocomplete="off"
          :aria-invalid="addError ? 'true' : undefined"
          :aria-describedby="addError ? `${id}-error` : undefined"
        />
      </div>
      <Button
        type="submit"
        :disabled="adding || !draft.trim() || domains.length >= LIMITS.domainsPerTeam"
      >
        {{ adding ? 'Adding…' : 'Add domain' }}
      </Button>
    </form>
    <p v-if="addError" :id="`${id}-error`" class="text-sm text-bad" role="alert">{{ addError }}</p>

    <p
      v-if="domains.length === 0"
      class="rounded-xl border border-dashed p-5 text-sm text-muted-foreground"
    >
      No domains yet.
    </p>
    <ul v-else class="flex flex-col gap-3" data-testid="domains">
      <li
        v-for="domain in domains"
        :key="domain.domain"
        class="flex flex-col gap-3 rounded-xl border bg-surface p-4"
      >
        <div class="flex flex-wrap items-center gap-3">
          <span class="flex-1 font-medium">{{ domain.domain }}</span>
          <Badge :tone="statusBadge[domain.status].tone">
            {{ statusBadge[domain.status].label }}
          </Badge>
        </div>
        <p v-if="domain.verifiedAt" class="text-xs text-muted-foreground">
          Verified {{ formatDate(new Date(domain.verifiedAt)) }}
        </p>
        <template v-if="canManage && domain.status !== 'verified'">
          <ol class="ml-5 list-decimal text-sm text-ink-soft">
            <li>Open the DNS settings where {{ domain.domain }} is managed.</li>
            <li>Add a TXT record with the name and value below.</li>
            <li>Save it, wait a few minutes, then press Check now.</li>
          </ol>
          <dl class="grid gap-2 text-sm sm:grid-cols-[auto_1fr_auto] sm:items-center">
            <dt class="font-medium">Type</dt>
            <dd class="font-mono sm:col-span-2">TXT</dd>
            <dt class="font-medium">Name</dt>
            <dd class="font-mono break-all" data-testid="txt-name">{{ domain.record.name }}</dd>
            <dd><CopyButton :value="domain.record.name" label="record name" /></dd>
            <dt class="font-medium">Value</dt>
            <dd class="font-mono break-all" data-testid="txt-value">{{ domain.record.value }}</dd>
            <dd><CopyButton :value="domain.record.value" label="record value" /></dd>
          </dl>
        </template>
        <div v-if="canManage" class="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="checking !== null"
            @click="checkDomain(domain.domain)"
          >
            {{ checking === domain.domain ? 'Checking…' : 'Check now' }}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="text-bad hover:text-bad"
            :aria-label="`Remove ${domain.domain}`"
            @click="removing = domain.domain"
          >
            Remove
          </Button>
        </div>
        <p
          :class="notes[domain.domain]?.bad ? 'text-sm text-bad' : 'text-sm text-good'"
          role="status"
        >
          {{ notes[domain.domain]?.text ?? '' }}
        </p>
      </li>
    </ul>
  </section>

  <ConfirmDialog
    :open="removing !== null"
    title="Remove this domain?"
    description="It no longer shows beside the team name on the verify page. You can add it again later."
    confirm-label="Remove domain"
    :confirm="confirmRemove"
    @update:open="(open) => !open && (removing = null)"
  />
</template>
