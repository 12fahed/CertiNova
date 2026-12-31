<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import type { AuthAction } from '@/composables/accounts/useAuthFlow.ts'
import { emailProblem } from '@/lib/accounts/auth-errors.ts'
import { focusFirstInvalid } from '@/lib/focus-invalid.ts'
import FormField from './FormField.vue'
import FormProblem from './FormProblem.vue'

/**
 * "Email me a sign-in code": sends one email with a code and a link, then asks for the code.
 * The link in the same email signs in too, through the auth callback.
 */
const props = defineProps<{ action: AuthAction; captchaReady: boolean }>()
const email = defineModel<string>('email', { required: true })
const emit = defineEmits<{ send: []; verify: [code: string] }>()

const sent = defineModel<boolean>('sent', { required: true })
const code = ref('')
const touched = ref(false)
const codeField = ref<HTMLElement | null>(null)

const emailError = computed(() => emailProblem(email.value))
const codeError = computed(() =>
  /^\d{6,10}$/.test(code.value.replace(/\s/g, '')) ? null : 'Enter the code from the email.',
)

function send(event: Event): void {
  touched.value = true
  if (emailError.value || !props.captchaReady) return void focusFirstInvalid(event)
  touched.value = false
  emit('send')
}

async function verify(event: Event): Promise<void> {
  touched.value = true
  if (codeError.value) return focusFirstInvalid(event)
  emit('verify', code.value.replace(/\s/g, ''))
}

defineExpose({
  async focusCode() {
    await nextTick()
    codeField.value?.querySelector('input')?.focus()
  },
})
</script>

<template>
  <form v-if="!sent" class="flex flex-col gap-4" novalidate @submit.prevent="send">
    <FormField
      v-model="email"
      label="Email"
      type="email"
      autocomplete="email"
      inputmode="email"
      :error="touched ? emailError : null"
    />
    <slot />
    <FormProblem :message="action.problem.value" />
    <Button type="submit" :disabled="action.pending.value">
      {{ action.pending.value ? 'Sending…' : 'Email me a sign-in code' }}
    </Button>
  </form>
  <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="verify">
    <p class="text-sm" role="status">
      We sent a code to <strong class="font-semibold break-all">{{ email }}</strong>. Type it here,
      or open the link in the same email.
    </p>
    <div ref="codeField">
      <FormField
        v-model="code"
        label="Sign-in code"
        autocomplete="one-time-code"
        inputmode="numeric"
        :maxlength="12"
        :error="touched ? codeError : null"
      />
    </div>
    <FormProblem :message="action.problem.value" />
    <Button type="submit" :disabled="action.pending.value">
      {{ action.pending.value ? 'Checking…' : 'Sign in' }}
    </Button>
    <Button type="button" variant="ghost" :disabled="action.pending.value" @click="sent = false">
      Use another email or send again
    </Button>
  </form>
</template>
