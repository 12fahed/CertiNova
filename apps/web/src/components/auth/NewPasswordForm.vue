<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import { passwordProblem } from '@/lib/accounts/auth-errors.ts'
import { focusFirstInvalid } from '@/lib/focus-invalid.ts'
import FormField from './FormField.vue'
import FormProblem from './FormProblem.vue'

/** A new password, typed twice. `submit` resolves when it is saved, or rejects with a message. */
const props = defineProps<{
  submitLabel: string
  submit: (password: string) => Promise<void>
}>()
const emit = defineEmits<{ done: [] }>()

const password = ref('')
const again = ref('')
const touched = ref(false)
const pending = ref(false)
const problem = ref<string | null>(null)
const errors = computed(() => ({
  password: passwordProblem(password.value),
  again: again.value === password.value ? null : 'The passwords don’t match.',
}))

async function onSubmit(event: Event): Promise<void> {
  touched.value = true
  if (errors.value.password || errors.value.again) return focusFirstInvalid(event)
  if (pending.value) return
  pending.value = true
  problem.value = null
  try {
    await props.submit(password.value)
    password.value = ''
    again.value = ''
    touched.value = false
    emit('done')
  } catch (error) {
    problem.value = error instanceof Error ? error.message : String(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
    <FormField
      v-model="password"
      label="New password"
      type="password"
      autocomplete="new-password"
      hint="At least 8 characters."
      :error="touched ? errors.password : null"
    />
    <FormField
      v-model="again"
      label="New password again"
      type="password"
      autocomplete="new-password"
      :error="touched ? errors.again : null"
    />
    <FormProblem :message="problem" />
    <Button type="submit" class="self-start" :disabled="pending">
      {{ pending ? 'Saving…' : submitLabel }}
    </Button>
  </form>
</template>
