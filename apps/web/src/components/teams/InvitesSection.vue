<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { Link, X } from '@lucide/vue'
import type { InviteRole, TeamInvite } from '@certinova/storage/supabase'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Button } from '@/components/ui/button/index.ts'
import { errorMessage } from '@/lib/errors.ts'
import { formatDate } from '@/lib/format.ts'
import { inviteLink } from '@/lib/teams/invite-link.ts'
import { roleDescriptions, roleLabels } from '@/lib/teams/roles.ts'
import InviteLinkPanel from './InviteLinkPanel.vue'
import RoleBadge from './RoleBadge.vue'
import RoleSelect from './RoleSelect.vue'

/** Invite by link: pick a role, copy the link once, and see or revoke what is pending. */
const props = defineProps<{
  roles: readonly InviteRole[]
  invites: readonly TeamInvite[]
  disabled: boolean
  create: (role: InviteRole) => Promise<string>
  revoke: (inviteId: string) => Promise<unknown>
}>()

const role = ref<InviteRole>(props.roles.includes('editor') ? 'editor' : props.roles[0]!)
const pending = ref(false)
const problem = shallowRef<string | null>(null)
const created = shallowRef<{ link: string; role: string } | null>(null)

async function createLink(): Promise<void> {
  pending.value = true
  problem.value = null
  try {
    const token = await props.create(role.value)
    created.value = {
      link: inviteLink(window.location.origin, token),
      role: roleLabels[role.value].toLowerCase(),
    }
  } catch (error) {
    problem.value = errorMessage(error)
  } finally {
    pending.value = false
  }
}

async function revokeInvite(invite: TeamInvite): Promise<void> {
  problem.value = null
  try {
    await props.revoke(invite.id)
  } catch (error) {
    problem.value = errorMessage(error)
  }
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="invites-heading">
    <SectionHeading variant="serif"><span id="invites-heading">Invite people</span></SectionHeading>
    <div class="flex flex-col gap-4 rounded-xl border bg-surface p-4">
      <InviteLinkPanel
        v-if="created"
        :link="created.link"
        :role="created.role"
        @done="created = null"
      />
      <form v-else class="flex flex-wrap items-end gap-3" @submit.prevent="createLink">
        <div class="flex flex-col gap-1.5">
          <span class="text-sm font-medium" aria-hidden="true">Invite as</span>
          <RoleSelect v-model="role" :roles="roles" label="Invite as" :disabled="disabled" />
        </div>
        <p class="min-w-0 flex-[1_1_200px] text-xs text-muted-foreground">
          {{ roleDescriptions[role] }}
        </p>
        <Button type="submit" :disabled="disabled || pending">
          <Link aria-hidden="true" />
          {{ pending ? 'Creating…' : 'Create invite link' }}
        </Button>
      </form>
      <p v-if="problem" class="text-sm text-bad" role="alert">{{ problem }}</p>

      <div class="flex flex-col gap-2">
        <h3
          class="font-sans text-[13px] font-semibold tracking-wider text-muted-foreground uppercase"
        >
          Pending invites
        </h3>
        <p v-if="invites.length === 0" class="text-sm text-muted-foreground">No pending invites.</p>
        <ul v-else class="flex flex-col divide-y divide-hairline">
          <li
            v-for="invite in invites"
            :key="invite.id"
            class="flex items-center gap-3 py-2 text-sm"
            data-testid="pending-invite"
          >
            <RoleBadge :role="invite.role" />
            <span class="flex-1 text-muted-foreground">
              Made {{ formatDate(new Date(invite.createdAt)) }} · works until
              {{ formatDate(new Date(invite.expiresAt)) }}
            </span>
            <Button
              variant="ghost"
              size="sm"
              :disabled="disabled"
              :aria-label="`Revoke the ${roleLabels[invite.role].toLowerCase()} invite made ${formatDate(new Date(invite.createdAt))}`"
              @click="revokeInvite(invite)"
            >
              <X aria-hidden="true" />
              Revoke
            </Button>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
