<script setup lang="ts">
import { ref, useId } from 'vue'
import { Check, ClipboardCopy } from '@lucide/vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { useDiagnosticReport } from '@/composables/useDiagnosticReport.ts'
import { REPORT_CONTENTS } from '@/lib/diagnostics/report.ts'

/** "Copy diagnostic report…": shows the report first, then copies it for a bug report. */
withDefaults(defineProps<{ size?: 'default' | 'sm' }>(), { size: 'default' })

const report = useDiagnosticReport()
const id = useId()
const open = ref(false)
const text = ref<string | null>(null)
const status = ref<'copied' | 'failed' | null>(null)

async function show(): Promise<void> {
  text.value = null
  status.value = null
  open.value = true
  text.value = await report.text()
}

async function copy(): Promise<void> {
  if (!text.value) return
  try {
    await navigator.clipboard.writeText(text.value)
    status.value = 'copied'
  } catch {
    status.value = 'failed'
  }
}
</script>

<template>
  <Button variant="outline" :size="size" @click="show">
    <ClipboardCopy aria-hidden="true" />
    Copy diagnostic report…
  </Button>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-2xl" :aria-describedby="`${id}-contents`">
      <DialogHeader>
        <DialogTitle>Diagnostic report</DialogTitle>
        <DialogDescription :id="`${id}-contents`">
          <strong class="font-medium">What’s in it:</strong> {{ REPORT_CONTENTS }}
        </DialogDescription>
      </DialogHeader>
      <p v-if="!text" class="text-sm text-muted-foreground" role="status">Gathering…</p>
      <pre
        v-else
        class="max-h-80 overflow-auto rounded-lg border bg-sand/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap"
        tabindex="0"
        aria-label="Report text"
        data-testid="diagnostic-text"
        >{{ text }}</pre>
      <p
        class="text-sm"
        :class="status === 'failed' ? 'text-bad' : 'text-good'"
        role="status"
        aria-live="polite"
      >
        <template v-if="status === 'copied'">Copied. Paste it into your bug report.</template>
        <template v-else-if="status === 'failed'">
          Couldn’t copy. Select the text above and copy it.
        </template>
      </p>
      <DialogFooter>
        <Button variant="outline" @click="open = false">Close</Button>
        <Button :disabled="!text" @click="copy">
          <component :is="status === 'copied' ? Check : ClipboardCopy" aria-hidden="true" />
          Copy report
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
