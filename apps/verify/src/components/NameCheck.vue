<script setup lang="ts">
import { ref, useId } from 'vue'
import { Check, Lock } from '@lucide/vue'
import { matchesName, type CertificateRecord } from '@certinova/record'
import UiButton from './ui/UiButton.vue'

const props = defineProps<{ record: CertificateRecord }>()
const emit = defineEmits<{ matched: [name: string] }>()

const id = useId()
const typed = ref('')
const outcome = ref<'match' | 'no_match' | null>(null)
const matchedName = ref<string | null>(null)

function check(): void {
  const name = typed.value.trim()
  if (!name) return
  if (matchesName(props.record, name)) {
    outcome.value = 'match'
    matchedName.value = name
    emit('matched', name)
  } else {
    outcome.value = 'no_match'
  }
}
</script>

<template>
  <div class="rounded-xl border border-border bg-surface p-4" data-testid="name-check">
    <p class="flex items-center gap-2 text-sm font-medium">
      <Lock class="size-4 text-icon-muted" aria-hidden="true" />
      The issuer hid the recipient’s name.
    </p>
    <p class="mt-1 text-sm text-muted-foreground">
      If you know it, type it to check. The name is checked on this device and never sent.
    </p>
    <form class="mt-3 flex flex-col gap-2 sm:flex-row" @submit.prevent="check">
      <label :for="id" class="sr-only">Type the recipient’s name to check</label>
      <input
        :id="id"
        v-model="typed"
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Type the recipient’s name to check"
        :aria-invalid="outcome === 'no_match' || undefined"
        :aria-describedby="outcome ? `${id}-result` : undefined"
        class="h-10 w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-muted-foreground aria-invalid:border-bad"
        @input="outcome = null"
      />
      <UiButton type="submit" variant="outline" :disabled="!typed.trim()">Check name</UiButton>
    </form>
    <p
      v-if="outcome"
      :id="`${id}-result`"
      role="status"
      :class="['mt-2 text-sm font-medium', outcome === 'match' ? 'text-good' : 'text-bad']"
    >
      <template v-if="outcome === 'match'">
        <Check class="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
        Matches. Awarded to {{ matchedName }}.
      </template>
      <template v-else>That name doesn’t match this certificate.</template>
    </p>
  </div>
</template>
