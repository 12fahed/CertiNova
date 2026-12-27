<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AuthCard from '@/components/auth/AuthCard.vue'
import NewPasswordForm from '@/components/auth/NewPasswordForm.vue'
import { Button } from '@/components/ui/button/index.ts'
import { requireAccounts } from '@/composables/accounts/useAccounts.ts'
import { authErrorMessage } from '@/lib/accounts/auth-errors.ts'

/** `/auth/reset`: the recovery link lands here signed in, to choose a new password. */
const context = requireAccounts()
const router = useRouter()
const state = ref<'loading' | 'ready' | 'expired' | 'done'>('loading')

onMounted(async () => {
  await context.start().catch(() => undefined)
  state.value = context.user.value ? 'ready' : 'expired'
})

async function save(password: string): Promise<void> {
  const accounts = await context.start()
  try {
    await accounts.auth.updatePassword(password)
  } catch (error) {
    throw new Error(authErrorMessage(error), { cause: error })
  }
}
</script>

<template>
  <AuthCard v-if="state === 'loading'" title="Choose a new password">
    <p class="text-sm text-muted-foreground" role="status">Checking your link…</p>
  </AuthCard>
  <AuthCard
    v-else-if="state === 'expired'"
    title="This link has expired"
    description="Reset links work once and for a short time. Ask for a new one."
  >
    <Button as-child><RouterLink to="/forgot-password">Send a new link</RouterLink></Button>
  </AuthCard>
  <AuthCard v-else-if="state === 'done'" title="Password changed">
    <p class="text-sm" role="status">You’re signed in with your new password.</p>
    <Button class="self-start" @click="router.replace('/')">Continue</Button>
  </AuthCard>
  <AuthCard
    v-else
    title="Choose a new password"
    :description="`For ${context.user.value?.email ?? 'your account'}.`"
  >
    <NewPasswordForm submit-label="Save password" :submit="save" @done="state = 'done'" />
  </AuthCard>
</template>
