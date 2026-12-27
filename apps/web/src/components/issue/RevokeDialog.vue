<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { REVOCATION_REASONS, type RevocationReason } from '@certinova/directory-client'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { plural } from '@/lib/format.ts'
import { REASON_LABELS } from '@/lib/signing/batch-revocations.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'

/** Revoke certificates with a reason. The verify page then shows them as revoked. */
const props = defineProps<{
  /** How many certificates; null: the whole batch. */
  count: number | null
  confirm: (reason: RevocationReason) => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const id = useId()
const reason = ref<RevocationReason>('issued_in_error')
const pending = ref(false)
const failure = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  reason.value = 'issued_in_error'
  failure.value = null
})

async function submit(): Promise<void> {
  if (pending.value) return
  pending.value = true
  failure.value = null
  try {
    await props.confirm(reason.value)
    open.value = false
  } catch (error) {
    failure.value = directoryMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <form class="flex flex-col gap-4" @submit.prevent="submit">
        <DialogHeader>
          <DialogTitle>
            {{ count === null ? 'Revoke this batch?' : `Revoke ${plural(count, 'certificate')}?` }}
          </DialogTitle>
          <DialogDescription>
            Anyone who checks
            {{ count === 1 ? 'it' : 'them' }} on the verify page sees that
            {{ count === 1 ? 'it was' : 'they were' }} revoked. You can undo this later.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-1.5">
          <label :for="id" class="text-sm font-medium">Reason</label>
          <select
            :id="id"
            v-model="reason"
            class="h-10 rounded-lg border border-input bg-surface px-3 text-sm"
          >
            <option v-for="code in REVOCATION_REASONS" :key="code" :value="code">
              {{ REASON_LABELS[code] }}
            </option>
          </select>
        </div>
        <p v-if="pending" class="text-sm text-muted-foreground" role="status">Revoking…</p>
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" variant="destructive" :disabled="pending">Revoke</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
