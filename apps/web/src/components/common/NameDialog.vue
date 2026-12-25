<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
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
import { MAX_NAME_LENGTH } from '@/database/settings-keys.ts'
import { errorMessage } from '@/lib/errors.ts'

/** Asks for one name. `submit` resolves to close the dialog, or rejects to show the error. */
const props = withDefaults(
  defineProps<{
    title: string
    label: string
    submitLabel: string
    description?: string | undefined
    initial?: string
    submit: (name: string) => Promise<void>
  }>(),
  { description: undefined, initial: '' },
)

const open = defineModel<boolean>('open', { required: true })
const id = useId()
const name = ref(props.initial)
const touched = ref(false)
const failure = ref<string | null>(null)
const pending = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.initial
  touched.value = false
  failure.value = null
})

const problem = computed(() => {
  const trimmed = name.value.trim()
  if (trimmed.length === 0) return 'Enter a name.'
  if (trimmed.length > MAX_NAME_LENGTH) return `Keep it under ${MAX_NAME_LENGTH} characters.`
  return null
})
const shownError = computed(() => failure.value ?? (touched.value ? problem.value : null))

async function onSubmit(): Promise<void> {
  touched.value = true
  if (problem.value || pending.value) return
  pending.value = true
  failure.value = null
  try {
    await props.submit(name.value.trim())
    open.value = false
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent :aria-describedby="description ? `${id}-description` : undefined">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
        <DialogHeader>
          <DialogTitle>{{ title }}</DialogTitle>
          <DialogDescription v-if="description" :id="`${id}-description`">
            {{ description }}
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-1.5">
          <label :for="id" class="text-sm font-medium">{{ label }}</label>
          <Input
            :id="id"
            v-model="name"
            autocomplete="off"
            :maxlength="MAX_NAME_LENGTH + 1"
            :aria-invalid="shownError ? 'true' : undefined"
            :aria-describedby="shownError ? `${id}-error` : undefined"
            @blur="touched = true"
          />
          <p v-if="shownError" :id="`${id}-error`" class="text-sm text-bad" role="alert">
            {{ shownError }}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit" :disabled="pending">{{ submitLabel }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
