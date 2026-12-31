<script setup lang="ts">
import { computed, ref } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import type { AuthAction } from '@/composables/accounts/useAuthFlow.ts'
import { emailProblem } from '@/lib/accounts/auth-errors.ts'
import { focusFirstInvalid } from '@/lib/focus-invalid.ts'
import FormField from './FormField.vue'
import FormProblem from './FormProblem.vue'

/** Email and password. The parent signs in; this checks the fields first. */
const props = defineProps<{ action: AuthAction; captchaReady: boolean }>()
const email = defineModel<string>('email', { required: true })
const emit = defineEmits<{ submit: [password: string] }>()

const password = ref('')
const touched = ref(false)
const errors = computed(() => ({
  email: emailProblem(email.value),
  password: password.value ? null : 'Enter your password.',
}))

function onSubmit(event: Event): void {
  touched.value = true
  if (errors.value.email || errors.value.password || !props.captchaReady) {
    return void focusFirstInvalid(event)
  }
  emit('submit', password.value)
}
</script>

<template>
  <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
    <FormField
      v-model="email"
      label="Email"
      type="email"
      autocomplete="email"
      inputmode="email"
      :error="touched ? errors.email : null"
    />
    <FormField
      v-model="password"
      label="Password"
      type="password"
      autocomplete="current-password"
      :error="touched ? errors.password : null"
    />
    <slot />
    <FormProblem :message="action.problem.value" />
    <Button type="submit" :disabled="action.pending.value">
      {{ action.pending.value ? 'Signing in…' : 'Sign in' }}
    </Button>
  </form>
</template>
