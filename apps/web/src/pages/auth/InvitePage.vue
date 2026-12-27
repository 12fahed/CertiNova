<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Users } from '@lucide/vue'
import AuthCard from '@/components/auth/AuthCard.vue'
import FormProblem from '@/components/auth/FormProblem.vue'
import { Badge } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { requireAccounts } from '@/composables/accounts/useAccounts.ts'
import { createInviteFlow } from '@/composables/teams/invite-flow.ts'
import { useSession } from '@/database/session.ts'
import { formatDate } from '@/lib/format.ts'
import { pendingInvite, tokenFromHash } from '@/lib/teams/invite-link.ts'
import { roleDescriptions, roleLabels, roleTones } from '@/lib/teams/roles.ts'

/** `/invite#<token>`: who invited you where, then join. Signing in keeps the token on this device. */
const context = requireAccounts()
const session = useSession()
const route = useRoute()
const router = useRouter()

const token = tokenFromHash(route.hash) ?? pendingInvite.get()
if (token) pendingInvite.set(token)
// Keep the token out of history once read.
if (route.hash) void router.replace({ path: '/invite', hash: '' })

async function open(teamId: string): Promise<void> {
  pendingInvite.clear()
  await session.refreshWorkspaces()
  await session.selectWorkspace(teamId)
  await router.push('/')
}

const flow = createInviteFlow({
  token,
  signedIn: () => context.user.value !== null,
  invites: async () => (context.user.value ? (await context.start()).services.invites : null),
  isMember: (teamId) => session.workspaces.value.some((w) => w.id === teamId),
  join: open,
})
const state = flow.state

onMounted(async () => {
  await context.start().catch(() => undefined)
  await flow.load()
})
watch(
  () => context.user.value?.id,
  () => void flow.load(),
)

const preview = computed(() => {
  const s = state.value
  return 'preview' in s ? s.preview : null
})
const nextQuery = { next: '/invite' }
</script>

<template>
  <AuthCard v-if="state.kind === 'missing'" title="This invite link is incomplete">
    <p class="text-sm">Open the whole link from the message you got, or ask for a new one.</p>
  </AuthCard>

  <AuthCard
    v-else-if="state.kind === 'signed-out'"
    title="You’re invited to a team"
    description="Sign in or create an account to see the invite and join. We’ll bring you back here."
  >
    <div class="flex flex-col gap-2">
      <Button as-child>
        <RouterLink :to="{ path: '/sign-in', query: nextQuery }">Sign in</RouterLink>
      </Button>
      <Button variant="outline" as-child>
        <RouterLink :to="{ path: '/sign-up', query: nextQuery }">Create an account</RouterLink>
      </Button>
    </div>
  </AuthCard>

  <AuthCard v-else-if="state.kind === 'loading'" title="Team invite">
    <p class="text-sm text-muted-foreground" role="status">Opening the invite…</p>
  </AuthCard>

  <AuthCard v-else-if="state.kind === 'failed'" title="This invite didn’t open">
    <FormProblem :message="state.message" />
    <Button variant="outline" class="self-start" @click="flow.load()">Try again</Button>
  </AuthCard>

  <AuthCard v-else-if="preview" :title="`Join ${preview.teamName}`">
    <div class="flex items-center gap-3 rounded-xl border bg-background p-4">
      <span class="grid size-10 place-items-center rounded-lg bg-oat" aria-hidden="true">
        <Users class="size-5" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <span class="truncate font-semibold">{{ preview.teamName }}</span>
        <span class="text-xs text-muted-foreground">{{ roleDescriptions[preview.role] }}</span>
      </div>
      <Badge :tone="roleTones[preview.role]">{{ roleLabels[preview.role] }}</Badge>
    </div>

    <template v-if="state.kind === 'open' || state.kind === 'joining'">
      <p class="text-sm text-muted-foreground">
        The link works until {{ formatDate(new Date(preview.expiresAt)) }}. Your personal workspace
        stays on this device.
      </p>
      <Button :disabled="state.kind === 'joining'" @click="flow.accept()">
        {{ state.kind === 'joining' ? 'Joining…' : `Join as ${roleLabels[preview.role]}` }}
      </Button>
      <p v-if="state.kind === 'joining'" class="sr-only" role="status">Joining the team…</p>
    </template>
    <template v-else-if="state.kind === 'member'">
      <p class="text-sm" role="status">You’re already in this team.</p>
      <Button @click="open(state.teamId)">Open {{ preview.teamName }}</Button>
    </template>
    <FormProblem v-else-if="state.kind === 'closed'" :message="state.message" />
  </AuthCard>
</template>
