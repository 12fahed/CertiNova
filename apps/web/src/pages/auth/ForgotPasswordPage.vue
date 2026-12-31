<script setup lang="ts">
import { computed, ref } from 'vue'
import AuthCard from '@/components/auth/AuthCard.vue'
import CheckEmail from '@/components/auth/CheckEmail.vue'
import FormField from '@/components/auth/FormField.vue'
import FormProblem from '@/components/auth/FormProblem.vue'
import TurnstileWidget from '@/components/auth/TurnstileWidget.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useAuthFlow } from '@/composables/accounts/useAuthFlow.ts'
import { emailProblem } from '@/lib/accounts/auth-errors.ts'
import { resetUrl } from '@/lib/accounts/redirect.ts'
import { focusFirstInvalid } from '@/lib/focus-invalid.ts'

/** `/forgot-password`: sends a link that opens the set-new-password page. */
const { options, action, withNext } = useAuthFlow()

const email = ref('')
const touched = ref(false)
const captcha = ref<string | null>(null)
const turnstile = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const sentTo = ref<string | null>(null)
const problem = computed(() => emailProblem(email.value))

async function onSubmit(event: Event): Promise<void> {
  touched.value = true
  if (problem.value || (options.turnstileSiteKey && !captcha.value)) return focusFirstInvalid(event)
  const ok = await action.run((accounts) =>
    accounts.auth.resetPassword({
      email: email.value.trim(),
      redirectTo: resetUrl(window.location.origin),
      ...(captcha.value ? { captchaToken: captcha.value } : {}),
    }),
  )
  turnstile.value?.reset()
  if (ok) sentTo.value = email.value.trim()
}
</script>

<template>
  <AuthCard v-if="sentTo" title="Check your email">
    <CheckEmail :email="sentTo" action="choose a new password" />
    <template #footer>
      <RouterLink :to="withNext('/sign-in')" class="text-brand-ink underline underline-offset-2">
        Back to sign in
      </RouterLink>
    </template>
  </AuthCard>
  <AuthCard
    v-else
    title="Reset your password"
    description="We’ll email you a link to choose a new one."
  >
    <form class="flex flex-col gap-4" novalidate @submit.prevent="onSubmit">
      <FormField
        v-model="email"
        label="Email"
        type="email"
        autocomplete="email"
        inputmode="email"
        :error="touched ? problem : null"
      />
      <TurnstileWidget
        v-if="options.turnstileSiteKey"
        ref="turnstile"
        v-model="captcha"
        :site-key="options.turnstileSiteKey"
      />
      <FormProblem :message="action.problem.value" />
      <Button type="submit" :disabled="action.pending.value">
        {{ action.pending.value ? 'Sending…' : 'Send reset link' }}
      </Button>
    </form>
    <template #footer>
      <RouterLink :to="withNext('/sign-in')" class="text-brand-ink underline underline-offset-2">
        Back to sign in
      </RouterLink>
    </template>
  </AuthCard>
</template>
