<script setup lang="ts">
import { ref } from 'vue'
import { Pin } from '@lucide/vue'
import type { DesignVersionSummary } from '@certinova/storage'
import { Button } from '@/components/ui/button/index.ts'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { errorMessage } from '@/lib/errors.ts'

/** Saved versions, newest first. Restoring is one undo step; storage also snapshots first. */
const open = defineModel<boolean>('open', { required: true })
const { session, editable } = useStudio()
const restoring = ref<string | null>(null)
const message = ref<string | null>(null)
const failure = ref<string | null>(null)

const reasons: Record<DesignVersionSummary['reason'], string> = {
  manual: 'Saved',
  issue: 'Used for issuing',
  restore: 'Before a restore',
}

const when = (time: number) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time)

async function restore(version: DesignVersionSummary): Promise<void> {
  restoring.value = version.id
  message.value = null
  failure.value = null
  try {
    await session.restoreVersion(version)
    message.value = `Version ${version.number} restored. Undo goes back to what you had.`
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    restoring.value = null
  }
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" class="w-[min(24rem,92vw)] gap-4 bg-surface p-5">
      <SheetTitle class="pr-10 font-serif text-xl font-medium">Versions</SheetTitle>
      <p class="text-sm text-muted-foreground">
        Your changes save on this device as you work. Versions are copies you can return to.
      </p>
      <p v-if="message" class="rounded-lg bg-good-soft p-3 text-sm text-good" role="status">
        {{ message }}
      </p>
      <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
      <p v-if="session.versions.value.length === 0" class="text-sm text-muted-foreground">
        No versions yet. Use “Save version” to keep a copy.
      </p>
      <ul v-else class="flex min-h-0 flex-col gap-2 overflow-y-auto" data-testid="versions">
        <li
          v-for="version in session.versions.value"
          :key="version.id"
          class="flex items-start gap-3 rounded-xl border p-3"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="flex items-center gap-1.5 text-sm font-semibold">
              Version {{ version.number }}
              <Pin
                v-if="version.pinned"
                class="size-3.5 text-muted-foreground"
                aria-label="Kept for an issued batch"
              />
            </span>
            <span v-if="version.label" class="truncate text-sm">{{ version.label }}</span>
            <span class="text-xs text-muted-foreground">
              {{ reasons[version.reason] }} · {{ when(version.createdAt) }}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            :disabled="!editable || restoring !== null"
            @click="restore(version)"
          >
            {{ restoring === version.id ? 'Restoring…' : 'Restore' }}
          </Button>
        </li>
      </ul>
    </SheetContent>
  </Sheet>
</template>
