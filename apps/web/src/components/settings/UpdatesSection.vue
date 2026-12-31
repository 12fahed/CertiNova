<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import { useUpdates } from '@/composables/useUpdates.ts'

/** Desktop: the start-up check and a check on demand. Results open the update notice. */
const updates = useUpdates()

const status = computed(() => {
  const state = updates?.state.value
  switch (state?.kind) {
    case 'checking':
      return 'Checking…'
    case 'up-to-date':
      return 'CertiNova is up to date.'
    case 'check-failed':
      return `Could not check for updates: ${state.message}`
    case 'available':
    case 'install-failed':
      return `CertiNova ${state.update.version} is available.`
    case 'downloading':
      return `Downloading CertiNova ${state.update.version}…`
    case 'installed':
      return `CertiNova ${state.update.version} is installed. Restart to use it.`
    default:
      return ''
  }
})

async function toggle(event: Event): Promise<void> {
  await updates?.setAutoCheck((event.target as HTMLInputElement).checked)
}
</script>

<template>
  <section v-if="updates" class="flex flex-col gap-3" aria-labelledby="updates-heading">
    <h2 id="updates-heading" class="text-xl font-medium">Updates</h2>
    <div class="flex flex-col gap-4 rounded-xl border bg-surface p-5 text-sm">
      <label class="flex items-start gap-3">
        <input
          type="checkbox"
          class="mt-0.5 size-4.5 accent-action"
          :checked="updates.autoCheck.value !== false"
          :disabled="updates.autoCheck.value === null"
          aria-describedby="updates-auto-hint"
          @change="toggle"
        />
        <span class="flex flex-col gap-1">
          <span>Check for updates when the app starts</span>
          <span id="updates-auto-hint" class="text-[13px] text-muted-foreground">
            At most once a day. CertiNova asks GitHub, which sees your IP address as with any
            download. Nothing is downloaded until you choose Install.
          </span>
        </span>
      </label>
      <div class="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          :disabled="['checking', 'downloading'].includes(updates.state.value.kind)"
          @click="updates.checkNow()"
        >
          Check for updates
        </Button>
        <p role="status" aria-live="polite" class="text-ink-soft">{{ status }}</p>
      </div>
    </div>
  </section>
</template>
