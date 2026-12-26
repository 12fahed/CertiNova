<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { Field } from '@certinova/render'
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
import { canAddField, newField } from '@/lib/design/fields.ts'

/** A new field: its label (the key comes from it) and a sample value for the preview. */
const open = defineModel<boolean>('open', { required: true })
const props = withDefaults(
  defineProps<{
    title?: string
    defaultLabel?: string
    defaultSample?: string
    sampleHint?: string | undefined
  }>(),
  { title: 'New field', defaultLabel: '', defaultSample: '', sampleHint: undefined },
)
const emit = defineEmits<{ create: [Field] }>()
const { session } = useStudio()
const id = useId()
const label = ref('')
const sample = ref('')
const tried = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  label.value = props.defaultLabel
  sample.value = props.defaultSample
  tried.value = false
})

const check = computed(() => {
  const doc = session.document.value
  return doc ? canAddField(doc, label.value) : { ok: false as const, reason: '' }
})
const key = computed(() => {
  const doc = session.document.value
  return doc && label.value.trim() ? newField(doc, label.value).key : ''
})

function create(): void {
  tried.value = true
  const doc = session.document.value
  if (!doc || !check.value.ok) return
  emit('create', newField(doc, label.value, sample.value.trim() || undefined))
  open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="create">
        <DialogHeader>
          <DialogTitle>{{ title }}</DialogTitle>
          <DialogDescription>
            A placeholder filled from your recipient list, one value per certificate.
          </DialogDescription>
        </DialogHeader>
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-label`" class="text-sm font-medium">Field name</label>
          <Input
            :id="`${id}-label`"
            v-model="label"
            maxlength="200"
            autocomplete="off"
            placeholder="For example: Course"
            :aria-invalid="tried && !check.ok ? 'true' : undefined"
          />
          <p v-if="key" class="text-xs text-muted-foreground">
            Column key: <span class="font-mono">{{ key }}</span>
          </p>
        </div>
        <div class="flex flex-col gap-1.5">
          <label :for="`${id}-sample`" class="text-sm font-medium">Sample value</label>
          <Input :id="`${id}-sample`" v-model="sample" maxlength="2000" autocomplete="off" />
          <p class="text-xs text-muted-foreground">
            {{ sampleHint ?? 'Shown in the studio until you load recipients.' }}
          </p>
        </div>
        <p v-if="tried && !check.ok" class="text-sm text-bad" role="alert">{{ check.reason }}</p>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit">Add field</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
