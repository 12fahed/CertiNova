<script setup lang="ts">
import { computed, ref } from 'vue'
import { FileSpreadsheet } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'

/** Shell only: import and mapping arrive in P5. Pasted text counts as unsaved work. */
const pasted = ref('')
const dirty = computed(() => pasted.value.trim().length > 0)
useLeaveGuard({ dirty })
</script>

<template>
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 md:px-8">
    <section
      class="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface px-6 py-10 text-center"
    >
      <FileSpreadsheet class="size-8 text-ink-soft" :stroke-width="1.5" aria-hidden="true" />
      <h2 class="text-xl font-medium">Import a spreadsheet</h2>
      <p class="max-w-md text-sm text-muted-foreground">
        CSV or Excel files. Rows are read on this device and never uploaded.
      </p>
      <Button variant="outline" disabled>Choose a file</Button>
    </section>
    <section class="flex flex-col gap-2">
      <label for="recipients-paste" class="text-sm font-medium">Or paste names, one per line</label>
      <textarea
        id="recipients-paste"
        v-model="pasted"
        rows="8"
        class="w-full rounded-lg border border-input bg-surface p-3 text-sm"
        placeholder="Neha Joshi&#10;Arav Gupta"
      />
    </section>
  </div>
</template>
