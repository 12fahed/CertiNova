<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import AuthCard from '@/components/auth/AuthCard.vue'
import CodeSignIn from '@/components/auth/CodeSignIn.vue'
import GoogleButton from '@/components/auth/GoogleButton.vue'
import PasswordSignIn from '@/components/auth/PasswordSignIn.vue'
import TurnstileWidget from '@/components/auth/TurnstileWidget.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useAuthFlow } from '@/composables/accounts/useAuthFlow.ts'

/** `/sign-in`: password, a code by email, or Google. Lands back where the person was. */
const { context, options, action, withNext, redirectTo, finish } = useAuthFlow()

const mode = ref<'password' | 'code'>('password')
const email = ref('')
const sent = ref(false)
const captcha = ref<string | null>(null)
const turnstile = ref<InstanceType<typeof TurnstileWidget> | null>(null)
const codeForm = ref<InstanceType<typeof CodeSignIn> | null>(null)
const captchaReady = () => !options.turnstileSiteKey || captcha.value !== null
const captchaToken = () => (captcha.value ? { captchaToken: captcha.value } : {})

// Already signed in (or the code's link finished in this tab): go on.
onMounted(() => void context.start().then(() => context.user.value && finish()))
watch(
  () => context.user.value,
  (user) => user && void finish(),
)

async function withPassword(password: string): Promise<void> {
  const ok = await action.run((accounts) =>
    accounts.auth.signInWithPassword({ email: email.value.trim(), password, ...captchaToken() }),
  )
  turnstile.value?.reset()
  if (ok) await finish()
}

async function sendCode(): Promise<void> {
  const ok = await action.run((accounts) =>
    accounts.auth.sendSignInCode({
      email: email.value.trim(),
      redirectTo: redirectTo(),
      createUser: false,
      ...captchaToken(),
    }),
  )
  turnstile.value?.reset()
  if (!ok) return
  sent.value = true
  await codeForm.value?.focusCode()
}

async function verify(code: string): Promise<void> {
  const ok = await action.run((accounts) =>
    accounts.auth.verifyCode({ email: email.value.trim(), code }),
  )
  if (ok) await finish()
}

function google(): void {
  void action.run((accounts) => accounts.auth.signInWithGoogle({ redirectTo: redirectTo() }))
}

function switchMode(next: 'password' | 'code'): void {
  mode.value = next
  sent.value = false
  action.problem.value = null
}
</script>

<template>
  <AuthCard
    title="Sign in"
    description="Work with your team and issue verifiable certificates. Personal workspaces stay on this device."
  >
    <template v-if="options.google">
      <GoogleButton :disabled="action.pending.value" @click="google" />
      <p class="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <span class="h-px flex-1 bg-border" />or<span class="h-px flex-1 bg-border" />
      </p>
    </template>

    <PasswordSignIn
      v-if="mode === 'password'"
      v-model:email="email"
      :action="action"
      :captcha-ready="captchaReady()"
      @submit="withPassword"
    >
      <TurnstileWidget
        v-if="options.turnstileSiteKey"
        ref="turnstile"
        v-model="captcha"
        :site-key="options.turnstileSiteKey"
      />
    </PasswordSignIn>
    <CodeSignIn
      v-else
      ref="codeForm"
      v-model:email="email"
      v-model:sent="sent"
      :action="action"
      :captcha-ready="captchaReady()"
      @send="sendCode"
      @verify="verify"
    >
      <TurnstileWidget
        v-if="options.turnstileSiteKey"
        ref="turnstile"
        v-model="captcha"
        :site-key="options.turnstileSiteKey"
      />
    </CodeSignIn>

    <Button v-if="mode === 'password'" variant="outline" class="w-full" @click="switchMode('code')">
      Email me a sign-in code instead
    </Button>
    <Button v-else variant="outline" class="w-full" @click="switchMode('password')">
      Use my password instead
    </Button>

    <template #footer>
      <RouterLink
        :to="withNext('/forgot-password')"
        class="text-brand-ink underline underline-offset-2"
      >
        Forgot your password?
      </RouterLink>
      <span>
        New to CertiNova?
        <RouterLink :to="withNext('/sign-up')" class="text-brand-ink underline underline-offset-2">
          Create an account
        </RouterLink>
      </span>
    </template>
  </AuthCard>
</template>
