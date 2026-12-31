<script setup lang="ts">
import { computed, ref } from 'vue'
import AuthCard from '@/components/auth/AuthCard.vue'
import CheckEmail from '@/components/auth/CheckEmail.vue'
import FormField from '@/components/auth/FormField.vue'
import FormProblem from '@/components/auth/FormProblem.vue'
import GoogleButton from '@/components/auth/GoogleButton.vue'
import TurnstileWidget from '@/components/auth/TurnstileWidget.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useAuthFlow } from '@/composables/accounts/useAuthFlow.ts'
import { emailProblem, passwordProblem } from '@/lib/accounts/auth-errors.ts'
import { focusFirstInvalid } from '@/lib/focus-invalid.ts'

/** `/sign-up`: name, email and password, then "check your email". */
const { options, action, withNext, redirectTo, finish } = useAuthFlow()

const name = ref('')
const email = ref('')
const password = ref('')
const captcha = ref<string | null>(null)
const turnstile = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const touched = ref(false)
const sentTo = ref<string | null>(null)

const errors = computed(() => ({
  name: name.value.trim() ? null : 'Enter your name. Teammates see it.',
  email: emailProblem(email.value),
  password: passwordProblem(password.value),
  captcha:
    options.turnstileSiteKey && !captcha.value ? 'Finish the human check above first.' : null,
}))
const shown = (field: keyof typeof errors.value) => (touched.value ? errors.value[field] : null)

async function onSubmit(event: Event): Promise<void> {
  touched.value = true
  if (Object.values(errors.value).some(Boolean)) return focusFirstInvalid(event)
  let confirm = true
  const ok = await action.run(async (accounts) => {
    const result = await accounts.auth.signUp({
      name: name.value.trim(),
      email: email.value.trim(),
      password: password.value,
      redirectTo: redirectTo(),
      ...(captcha.value ? { captchaToken: captcha.value } : {}),
    })
    confirm = result.needsConfirmation
  })
  turnstile.value?.reset()
  if (!ok) return
  if (confirm) sentTo.value = email.value.trim()
  else await finish()
}

function google(): void {
  void action.run((accounts) => accounts.auth.signInWithGoogle({ redirectTo: redirectTo() }))
}
</script>

<template>
  <AuthCard v-if="sentTo" title="Check your email">
    <CheckEmail :email="sentTo" action="confirm your account and sign in" />
    <template #footer>
      <RouterLink :to="withNext('/sign-in')" class="text-brand-ink underline underline-offset-2">
        Back to sign in
      </RouterLink>
    </template>
  </AuthCard>
  <AuthCard
    v-else
    title="Create an account"
    description="An account lets you work in team workspaces. Your personal workspace stays on this device."
  >
    <template v-if="options.google">
      <GoogleButton :disabled="action.pending.value" @click="google" />
      <p class="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span class="h-px flex-1 bg-border" />or<span class="h-px flex-1 bg-border" />
      </p>
    </template>
    <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
      <FormField v-model="name" label="Name" autocomplete="name" :error="shown('name')" />
      <FormField
        v-model="email"
        label="Email"
        type="email"
        autocomplete="email"
        inputmode="email"
        :error="shown('email')"
      />
      <FormField
        v-model="password"
        label="Password"
        type="password"
        autocomplete="new-password"
        hint="At least 8 characters."
        :error="shown('password')"
      />
      <template v-if="options.turnstileSiteKey">
        <TurnstileWidget ref="turnstile" v-model="captcha" :site-key="options.turnstileSiteKey" />
        <p v-if="shown('captcha')" class="text-sm text-bad">{{ shown('captcha') }}</p>
      </template>
      <FormProblem :message="action.problem.value" />
      <Button type="submit" :disabled="action.pending.value">
        {{ action.pending.value ? 'Creating your account…' : 'Create account' }}
      </Button>
    </form>
    <template #footer>
      <span>
        Already have an account?
        <RouterLink :to="withNext('/sign-in')" class="text-brand-ink underline underline-offset-2">
          Sign in
        </RouterLink>
      </span>
    </template>
  </AuthCard>
</template>
