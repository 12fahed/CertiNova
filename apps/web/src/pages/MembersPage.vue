<script setup lang="ts">
import { computed, onScopeDispose, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Users } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import InvitesSection from '@/components/teams/InvitesSection.vue'
import MembersSection from '@/components/teams/MembersSection.vue'
import TeamSettingsSection from '@/components/teams/TeamSettingsSection.vue'
import UsageMeters from '@/components/teams/UsageMeters.vue'
import { Button } from '@/components/ui/button/index.ts'
import { requireAccounts } from '@/composables/accounts/useAccounts.ts'
import { createTeamAdmin, type TeamAdmin } from '@/composables/teams/team-admin.ts'
import { useTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'
import { useSession } from '@/database/session.ts'
import { errorMessage } from '@/lib/errors.ts'
import { inviteRoles } from '@/lib/teams/roles.ts'

/** `/members`: the open team's people, invites, usage and settings. */
const accounts = requireAccounts()
const session = useSession()
const team = useTeamWorkspace()!
const router = useRouter()
const access = team.access

const current = computed(() => team.team.value)
const teamId = computed(() => current.value?.id ?? null)

// One admin model per open team; it reloads when the team's members, invites or usage change.
const admin = computed<TeamAdmin | null>(() => {
  const id = teamId.value
  const loaded = accounts.accounts.value
  if (!id || !loaded) return null
  return createTeamAdmin({
    teamId: id,
    services: loaded.services,
    manages: () => team.access.value.canManage,
    onTeamChanged: async () => {
      await session.refreshWorkspaces()
      await team.reloadMembers()
      if (!session.workspace.value) {
        await session.selectPersonal()
        await router.push('/')
      }
    },
  })
})
watch(admin, (next) => void next?.load(), { immediate: true })
onScopeDispose(
  team.onChanges((_changes, effects) => {
    if (effects.admin || effects.members || effects.workspaces) void admin.value?.load()
  }),
)

// Both end in the team leaving the list, which opens a personal workspace.
const leave = async () => admin.value?.leave()
const deleteTeam = async () => admin.value?.deleteTeam()
</script>

<template>
  <div class="flex max-w-4xl flex-col gap-8">
    <header class="flex flex-col gap-1">
      <p v-if="current" class="text-[13px] text-muted-foreground">{{ current.name }}</p>
      <h1 class="text-[34px] leading-tight font-normal">Members</h1>
    </header>

    <EmptyState
      v-if="!current"
      :icon="Users"
      title="Open a team workspace"
      description="Members belong to team workspaces. Switch to a team in the sidebar, or create one."
    >
      <Button as-child variant="outline"><RouterLink to="/">Back to projects</RouterLink></Button>
    </EmptyState>

    <template v-else-if="admin">
      <p v-if="admin.loading.value" class="text-sm text-muted-foreground" role="status">
        Loading members…
      </p>
      <p v-else-if="admin.error.value" class="text-sm text-bad" role="alert">
        {{ errorMessage(admin.error.value) }}
        <Button variant="link" class="h-auto p-0" @click="admin.load()">Try again</Button>
      </p>
      <template v-else>
        <MembersSection
          :members="admin.members.value"
          :my-role="access.role"
          :my-id="team.userId.value"
          :team-name="current.name"
          :disabled="access.offline"
          :set-role="admin.setRole"
          :remove="admin.remove"
          :transfer="admin.transfer"
          :leave="leave"
        />
        <InvitesSection
          v-if="access.canManage"
          :roles="inviteRoles(access.role)"
          :invites="admin.invites.value"
          :disabled="access.offline"
          :create="admin.createInvite"
          :revoke="admin.revoke"
        />
        <section
          v-if="admin.usage.value && admin.limits.value"
          class="flex flex-col gap-3"
          aria-labelledby="usage-heading"
        >
          <SectionHeading variant="serif"><span id="usage-heading">Usage</span></SectionHeading>
          <UsageMeters :usage="admin.usage.value" :limits="admin.limits.value" />
        </section>
        <TeamSettingsSection
          :name="current.name"
          :can-rename="access.canManage"
          :can-delete="access.isOwner && !access.offline"
          :rename="admin.rename"
          :remove="deleteTeam"
        />
      </template>
    </template>
  </div>
</template>
