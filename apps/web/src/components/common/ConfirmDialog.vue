<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { errorMessage } from '@/lib/errors.ts'

/** A destructive confirm. With `typeToConfirm`, the action stays off until that text is typed. */
const props = withDefaults(
  defineProps<{
    title: string
    description: string
    confirmLabel: string
    typeToConfirm?: string | undefined
    confirm: () => Promise<void>
  }>(),
  { typeToConfirm: undefined },
)

const open = defineModel<boolean>('open', { required: true })
const id = useId()
const typed = ref('')
const pending = ref(false)
const failure = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  typed.value = ''
  failure.value = null
})

const allowed = computed(
  () => !pending.value && (!props.typeToConfirm || typed.value.trim() === props.typeToConfirm),
)

async function onConfirm(): Promise<void> {
  if (!allowed.value) return
  pending.value = true
  failure.value = null
  try {
    await props.confirm()
    open.value = false
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <AlertDialog v-model:open="open">
    <AlertDialogContent>
      <form class="flex flex-col gap-4" @submit.prevent="onConfirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{{ title }}</AlertDialogTitle>
          <AlertDialogDescription>{{ description }}</AlertDialogDescription>
        </AlertDialogHeader>
        <div v-if="typeToConfirm" class="flex flex-col gap-1.5">
          <label :for="id" class="text-sm font-medium">
            Type <strong class="font-semibold">{{ typeToConfirm }}</strong> to confirm
          </label>
          <Input :id="id" v-model="typed" autocomplete="off" />
        </div>
        <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
          <Button type="submit" variant="destructive" :disabled="!allowed">
            {{ confirmLabel }}
          </Button>
        </AlertDialogFooter>
      </form>
    </AlertDialogContent>
  </AlertDialog>
</template>
