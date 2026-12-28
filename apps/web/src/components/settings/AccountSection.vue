<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { LogIn, LogOut } from '@lucide/vue'
import FormField from '@/components/auth/FormField.vue'
import FormProblem from '@/components/auth/FormProblem.vue'
import NewPasswordForm from '@/components/auth/NewPasswordForm.vue'
import DeleteAccountSection from '@/components/settings/DeleteAccountSection.vue'
import { Button } from '@/components/ui/button/index.ts'
import { useAccounts } from '@/composables/accounts/useAccounts.ts'
import { useSignOut } from '@/composables/accounts/useSignOut.ts'
import { authErrorMessage } from '@/lib/accounts/auth-errors.ts'

/** Settings › Account: name, email, password, sign out and delete. Only in builds with accounts. */
const accounts = useAccounts()
const signOut = useSignOut()
const user = computed(() => accounts?.user.value ?? null)

const name = ref(user.value?.name ?? '')
watch(user, (next) => (name.value = next?.name ?? ''))
const nameError = computed(() => (name.value.trim() ? null : 'Enter a name. Teammates see it.'))
const savingName = ref(false)
const nameProblem = ref<string | null>(null)
const nameSaved = ref(false)
const passwordSaved = ref(false)

async function saveName(): Promise<void> {
  if (nameError.value || savingName.value) return
  savingName.value = true
  nameProblem.value = null
  nameSaved.value = false
  try {
    await (await accounts!.start()).setDisplayName(name.value.trim())
    nameSaved.value = true
  } catch (error) {
    nameProblem.value = authErrorMessage(error)
  } finally {
    savingName.value = false
  }
}

async function changePassword(password: string): Promise<void> {
  passwordSaved.value = false
  try {
    await (await accounts!.start()).auth.updatePassword(password)
  } catch (error) {
    throw new Error(authErrorMessage(error), { cause: error })
  }
}
</script>

<template>
  <section id="account" class="flex flex-col gap-3" aria-labelledby="account-heading">
    <h2 id="account-heading" class="text-xl font-medium">Account</h2>
    <div v-if="!user" class="flex flex-col gap-3 rounded-xl border bg-surface p-5 text-sm">
      <p>Sign in to work with a team. Your personal workspace stays on this device either way.</p>
      <Button as-child class="self-start">
        <RouterLink :to="{ path: '/sign-in', query: { next: '/settings' } }">
          <LogIn aria-hidden="true" />
          Sign in
        </RouterLink>
      </Button>
    </div>
    <div v-else class="flex flex-col divide-y divide-hairline rounded-xl border bg-surface">
      <form class="flex flex-col gap-3 p-5" novalidate @submit.prevent="saveName">
        <FormField
          v-model="name"
          label="Display name"
          autocomplete="name"
          hint="Teammates see this name, for example on “… is editing”."
          :error="nameError"
        />
        <FormProblem :message="nameProblem" />
        <div class="flex items-center gap-3">
          <Button type="submit" variant="outline" :disabled="savingName">
            {{ savingName ? 'Saving…' : 'Save name' }}
          </Button>
          <span class="text-sm text-good" role="status">{{ nameSaved ? 'Saved.' : '' }}</span>
        </div>
      </form>
      <dl class="grid grid-cols-[auto_1fr] gap-x-6 p-5 text-sm">
        <dt class="text-muted-foreground">Email</dt>
        <dd class="break-all">{{ user.email }}</dd>
      </dl>
      <div class="flex flex-col gap-3 p-5">
        <h3 class="text-sm font-medium">Change password</h3>
        <NewPasswordForm
          submit-label="Change password"
          :submit="changePassword"
          @done="passwordSaved = true"
        />
        <p class="text-sm text-good" role="status">
          {{ passwordSaved ? 'Password changed.' : '' }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3 p-5">
        <p class="flex-1 text-sm text-muted-foreground">
          Signing out closes team workspaces on this device. Personal workspaces stay.
        </p>
        <Button variant="outline" @click="signOut()">
          <LogOut aria-hidden="true" />
          Sign out
        </Button>
      </div>
      <DeleteAccountSection />
    </div>
  </section>
</template>
