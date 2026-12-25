<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'

/** Shell only: the editor arrives in P3. The title field shows how unsaved changes are guarded. */
const route = useRoute()
const router = useRouter()
const capabilities = useCapabilities()

const title = ref('Certificate of participation')
const dirty = ref(false)
useLeaveGuard({ dirty })

function save(): void {
  dirty.value = false
}

async function done(): Promise<void> {
  save()
  await router.push(`/projects/${String(route.params['projectId'])}`)
}
</script>

<template>
  <Teleport to="#focus-actions" defer>
    <span v-if="dirty" class="text-sm text-muted-foreground" role="status">Unsaved changes</span>
    <Button variant="outline" :disabled="!dirty" @click="save">Save version</Button>
    <Button @click="done">Done</Button>
  </Teleport>

  <div class="flex flex-1 flex-col items-center gap-6 bg-sand px-4 py-10">
    <div
      class="flex aspect-[1.414] w-full max-w-3xl flex-col items-center justify-center gap-4 border-[1.5px] border-[#c9b79c] bg-[#fdfbf6] p-8 text-[#141413] shadow-lg"
    >
      <label for="studio-title" class="sr-only">Certificate title</label>
      <Input
        id="studio-title"
        v-model="title"
        class="max-w-md border-dashed bg-transparent text-center font-serif text-lg tracking-[0.15em] text-[#8a6a3e] uppercase"
        @input="dirty = true"
      />
      <p class="font-serif text-4xl italic">Recipient name</p>
      <span class="h-px w-2/5 bg-[#c9b79c]" />
    </div>
    <p class="max-w-xl text-center text-sm text-muted-foreground">
      The design studio arrives in a later step. Edit the title above, then try leaving to see the
      unsaved-changes check.
      <template v-if="capabilities.plainQr && !capabilities.verifiableCertificates">
        Designs here can hold a plain QR code with your own text or link.
      </template>
    </p>
  </div>
</template>
