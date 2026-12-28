<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Trash2 } from '@lucide/vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Button } from '@/components/ui/button/index.ts'
import { createAccountDeletion } from '@/composables/accounts/account-deletion.ts'
import { useAccounts } from '@/composables/accounts/useAccounts.ts'
import { useSigningServices } from '@/composables/signing/useSigningServices.ts'
import { showToast } from '@/composables/useToast.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'

/** Settings › Account › Delete account. Refused while the account is a shared team's only owner. */
const accounts = useAccounts()!
const session = useSession()
const router = useRouter()
const { keyStore } = useSigningServices()
const user = computed(() => accounts.user.value)

const deletion = createAccountDeletion({
  account: async () => (await accounts.start()).services.account,
  userId: () => user.value?.id ?? null,
  keyStore,
  onDeleted: async () => {
    const loaded = await accounts.start()
    if (session.kind.value === 'team') await session.selectPersonal()
    await loaded.client.auth.signOut({ scope: 'local' })
    await router.push('/')
    showToast('Your account is deleted. Your personal workspace is still on this device.')
  },
})
const { blocking, deleted, left, loading, error } = deletion
watch(
  () => user.value?.id,
  (id) => {
    if (id) void deletion.load()
  },
  { immediate: true },
)

const open = ref(false)
const ready = computed(() => !loading.value && !error.value && blocking.value.length === 0)

async function openMembers(teamId: string): Promise<void> {
  await session.selectWorkspace(teamId)
  await router.push('/members')
}
</script>

<template>
  <div class="flex flex-col gap-3 p-5" data-testid="delete-account">
    <h3 class="text-sm font-medium text-bad">Delete account</h3>
    <ul class="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-soft">
      <li>Your sign-in, display name and team memberships are deleted. This cannot be undone.</li>
      <li>
        Teams where you’re the only member are deleted with everything in them: projects, designs,
        lists, batches and files.
      </li>
      <li>
        Certificates your teams issued keep verifying: public keys stay in the directory so they can
        be checked.
      </li>
      <li>
        Your personal workspace stays on this device. To delete it too, go to
        <RouterLink to="/your-data" class="font-medium text-brand-ink underline underline-offset-2"
          >Your data</RouterLink
        >.
      </li>
    </ul>

    <p v-if="loading" class="text-sm text-muted-foreground" role="status">Checking your teams…</p>
    <div v-else-if="error" class="flex flex-col items-start gap-2">
      <p class="text-sm text-bad" role="alert">{{ errorMessage(error) }}</p>
      <Button variant="outline" size="sm" @click="deletion.load()">Try again</Button>
    </div>
    <template v-else>
      <div
        v-if="blocking.length > 0"
        class="flex flex-col gap-2 rounded-[10px] bg-warn-soft px-3.5 py-3 text-sm text-warn"
        data-testid="blocking-teams"
      >
        <p>
          You’re the only owner of {{ blocking.length === 1 ? 'a team' : 'teams' }} with other
          members. Make someone else an owner, or delete the team, first.
        </p>
        <ul class="flex flex-col gap-1.5">
          <li v-for="team in blocking" :key="team.id" class="flex flex-wrap items-center gap-2">
            <span class="flex-1 font-medium">{{ team.name }}</span>
            <Button variant="outline" size="sm" @click="openMembers(team.id)">Open members</Button>
          </li>
        </ul>
      </div>
      <p v-if="deleted.length > 0" class="text-sm text-ink-soft">
        Deleted with your account:
        <strong class="font-medium">{{ deleted.map((team) => team.name).join(', ') }}</strong>.
      </p>
      <p v-if="left.length > 0" class="text-sm text-ink-soft">
        You’ll leave:
        <strong class="font-medium">{{ left.map((team) => team.name).join(', ') }}</strong>. They
        stay with their other members.
      </p>
    </template>

    <Button variant="destructive" class="self-start" :disabled="!ready" @click="open = true">
      <Trash2 aria-hidden="true" />
      Delete account…
    </Button>
    <ConfirmDialog
      v-model:open="open"
      title="Delete your account?"
      description="Your account, your team memberships and the teams where you’re the only member are deleted. Your personal workspace stays on this device."
      confirm-label="Delete account"
      :type-to-confirm="user?.email ?? undefined"
      :confirm="deletion.remove"
    />
  </div>
</template>
