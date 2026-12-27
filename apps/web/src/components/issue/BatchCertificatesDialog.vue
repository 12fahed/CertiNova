<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import type { BatchCertificatesView } from '@/composables/issue/useBatchRevocations.ts'
import { plural } from '@/lib/format.ts'
import type { BatchCertificate } from '@/lib/signing/batch-revocations.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'

/** The certificates of a batch, with their status; owners and admins revoke or undo. */
const props = defineProps<{
  title: string
  /** Null while it loads. */
  view: BatchCertificatesView | null
  failure: string | null
  canRevoke: boolean
  undo: (ids: Uint8Array[]) => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ revoke: [certificates: BatchCertificate[]] }>()

const selected = ref(new Set<string>())
const pending = ref(false)
const problem = ref<string | null>(null)
const status = ref('')

watch(open, (isOpen) => {
  if (!isOpen) return
  selected.value = new Set()
  problem.value = null
  status.value = ''
})

const certificates = computed(() => props.view?.certificates ?? [])
const picked = computed(() => certificates.value.filter((c) => selected.value.has(c.idText)))
const pickedRevoked = computed(() => picked.value.filter((c) => props.view?.revoked.has(c.idText)))
const pickedValid = computed(() => picked.value.filter((c) => !props.view?.revoked.has(c.idText)))
const allPicked = computed(
  () => certificates.value.length > 0 && picked.value.length === certificates.value.length,
)

function toggle(certificate: BatchCertificate, on: boolean): void {
  const next = new Set(selected.value)
  if (on) next.add(certificate.idText)
  else next.delete(certificate.idText)
  selected.value = next
}

function toggleAll(on: boolean): void {
  selected.value = new Set(on ? certificates.value.map((c) => c.idText) : [])
}

async function undoPicked(): Promise<void> {
  const ids = pickedRevoked.value.map((c) => c.id)
  if (ids.length === 0 || pending.value) return
  pending.value = true
  problem.value = null
  try {
    await props.undo(ids)
    status.value = `${plural(ids.length, 'certificate')} valid again.`
    selected.value = new Set()
  } catch (error) {
    problem.value = directoryMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>
          Each certificate's short ID is printed on it. Revoked ones show as revoked on the verify
          page.
        </DialogDescription>
      </DialogHeader>
      <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
      <p v-else-if="!view" class="text-sm text-muted-foreground" role="status">
        Loading the certificates…
      </p>
      <template v-else>
        <div class="max-h-[50vh] overflow-y-auto rounded-xl border">
          <table class="w-full border-collapse text-sm" data-testid="batch-certificates">
            <thead class="sticky top-0 bg-surface">
              <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th v-if="canRevoke" scope="col" class="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    class="size-4 accent-action"
                    aria-label="Select all certificates"
                    :checked="allPicked"
                    @change="toggleAll(($event.target as HTMLInputElement).checked)"
                  />
                </th>
                <th scope="col" class="px-3 py-2 font-semibold">Name</th>
                <th scope="col" class="px-3 py-2 font-semibold">Short ID</th>
                <th scope="col" class="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="certificate in certificates"
                :key="certificate.idText"
                class="border-t border-hairline"
              >
                <td v-if="canRevoke" class="px-3 py-2">
                  <input
                    type="checkbox"
                    class="size-4 accent-action"
                    :aria-label="`Select ${certificate.name || certificate.shortId}`"
                    :checked="selected.has(certificate.idText)"
                    @change="toggle(certificate, ($event.target as HTMLInputElement).checked)"
                  />
                </td>
                <td class="px-3 py-2">{{ certificate.name || '—' }}</td>
                <td class="px-3 py-2 font-mono">{{ certificate.shortId }}</td>
                <td class="px-3 py-2">
                  <Badge v-if="view.revoked.has(certificate.idText)" tone="bad">Revoked</Badge>
                  <Badge v-else tone="good">Valid</Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="sr-only" role="status">{{ status }}</p>
        <p v-if="problem" class="text-sm text-bad" role="alert">{{ problem }}</p>
        <div v-if="canRevoke" class="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            :disabled="pending || pickedRevoked.length === 0"
            @click="undoPicked"
          >
            Undo revoke
          </Button>
          <Button
            variant="destructive"
            :disabled="pending || pickedValid.length === 0"
            @click="emit('revoke', pickedValid)"
          >
            Revoke selected…
          </Button>
        </div>
      </template>
    </DialogContent>
  </Dialog>
</template>
