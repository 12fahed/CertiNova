<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { useStudio } from '@/composables/studio/useStudio.ts'
import { errorMessage } from '@/lib/errors.ts'

/** P2.8 "Save version": a snapshot with an optional label. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [number] }>()
const { session } = useStudio()
const id = useId()
const label = ref('')
const pending = ref(false)
const failure = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  label.value = ''
  failure.value = null
})

async function save(): Promise<void> {
  if (pending.value) return
  pending.value = true
  failure.value = null
  try {
    const version = await session.saveVersion(label.value)
    open.value = false
    emit('saved', version.number)
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save">
        <DialogHeader>
          <DialogTitle>Save a version</DialogTitle>
          <DialogDescription>
            A copy of the design as it is now. You can go back to it from Versions. Each design
            keeps its last 20 versions.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-1.5">
          <label :for="id" class="text-sm font-medium">Label (optional)</label>
          <Input
            :id="id"
            v-model="label"
            autocomplete="off"
            maxlength="200"
            placeholder="For example: Approved by the dean"
          />
        </div>
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="pending">
            {{ pending ? 'Saving…' : 'Save version' }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
