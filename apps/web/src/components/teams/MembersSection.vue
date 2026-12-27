<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { Crown, Ellipsis, LogOut, UserMinus } from '@lucide/vue'
import type { TeamRole } from '@certinova/storage'
import type { TeamMember } from '@certinova/storage/supabase'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import { errorMessage } from '@/lib/errors.ts'
import { assignableRoles, canManageMember, canTransferTo, roleLabels } from '@/lib/teams/roles.ts'
import MemberAvatar from './MemberAvatar.vue'
import RoleBadge from './RoleBadge.vue'
import RoleSelect from './RoleSelect.vue'

/** Who is in the team. Owners and admins change roles and remove people within their rules. */
const props = defineProps<{
  members: readonly TeamMember[]
  /** The signed-in user's role; null while offline or unknown. */
  myRole: TeamRole | null
  myId: string | null
  teamName: string
  /** Offline: nothing changes. */
  disabled: boolean
  setRole: (userId: string, role: TeamRole) => Promise<unknown>
  remove: (userId: string) => Promise<unknown>
  transfer: (userId: string) => Promise<unknown>
  leave: () => Promise<void>
}>()

const problem = shallowRef<string | null>(null)
const busy = shallowRef<string | null>(null)

const nameOf = (member: TeamMember) => member.name?.trim() || member.email || 'Unnamed member'

async function changeRole(member: TeamMember, role: TeamRole): Promise<void> {
  if (role === member.role) return
  problem.value = null
  busy.value = member.userId
  try {
    await props.setRole(member.userId, role)
  } catch (error) {
    problem.value = errorMessage(error)
  } finally {
    busy.value = null
  }
}

type Pending =
  | { kind: 'remove'; member: TeamMember }
  | { kind: 'transfer'; member: TeamMember }
  | { kind: 'leave' }
const pending = shallowRef<Pending | null>(null)
const shown = shallowRef<Pending | null>(null)
const confirmOpen = computed({
  get: () => pending.value !== null,
  set: (open) => {
    if (!open) pending.value = null
  },
})
function ask(next: Pending): void {
  problem.value = null
  pending.value = next
  shown.value = next
}

const confirmCopy = computed(() => {
  const p = shown.value
  if (p?.kind === 'remove') {
    return {
      title: `Remove ${nameOf(p.member)}?`,
      description: `They lose access to “${props.teamName}” straight away. Their work stays in the team.`,
      label: 'Remove',
    }
  }
  if (p?.kind === 'transfer') {
    return {
      title: `Make ${nameOf(p.member)} the owner?`,
      description:
        'They become an owner and you become an admin. You can still edit and issue, but not delete the team or manage admins.',
      label: 'Hand over',
    }
  }
  return {
    title: `Leave ${props.teamName}?`,
    description:
      'You lose access to the team’s projects. Someone has to invite you again to come back.',
    label: 'Leave team',
  }
})

async function confirm(): Promise<void> {
  const p = pending.value
  if (p?.kind === 'remove') await props.remove(p.member.userId)
  else if (p?.kind === 'transfer') await props.transfer(p.member.userId)
  else if (p?.kind === 'leave') await props.leave()
}

const canAct = (member: TeamMember) =>
  member.userId !== props.myId &&
  !props.disabled &&
  (canManageMember(props.myRole, member.role) || canTransferTo(props.myRole, member.role))
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="members-heading">
    <SectionHeading variant="serif">
      <span id="members-heading">People</span>
      <template #actions>
        <Button variant="ghost" size="sm" :disabled="disabled" @click="ask({ kind: 'leave' })">
          <LogOut aria-hidden="true" />
          Leave team
        </Button>
      </template>
    </SectionHeading>
    <p v-if="problem" class="text-sm text-bad" role="alert">{{ problem }}</p>
    <ul class="flex flex-col divide-y divide-hairline rounded-xl border bg-surface">
      <li
        v-for="member in members"
        :key="member.userId"
        class="flex flex-wrap items-center gap-3 px-4 py-3"
        data-testid="member-row"
      >
        <MemberAvatar :name="member.name" :email="member.email" />
        <div class="flex min-w-0 flex-[1_1_200px] flex-col">
          <span class="truncate text-sm font-semibold">
            {{ nameOf(member) }}
            <span v-if="member.userId === myId" class="font-normal text-muted-foreground">
              (you)
            </span>
          </span>
          <span v-if="member.email" class="truncate text-xs text-muted-foreground">
            {{ member.email }}
          </span>
        </div>
        <RoleSelect
          v-if="
            member.userId !== myId && !disabled && assignableRoles(myRole, member.role).length > 1
          "
          :model-value="member.role"
          :roles="assignableRoles(myRole, member.role)"
          :label="`Role of ${nameOf(member)}`"
          :disabled="busy === member.userId"
          @update:model-value="changeRole(member, $event)"
        />
        <RoleBadge v-else :role="member.role" />
        <DropdownMenu v-if="canAct(member)">
          <DropdownMenuTrigger
            :aria-label="`Actions for ${nameOf(member)}`"
            class="grid size-8 place-items-center rounded-lg text-ink-soft hover:bg-sand"
          >
            <Ellipsis class="size-4" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="min-w-48">
            <DropdownMenuItem
              v-if="canTransferTo(myRole, member.role)"
              @select="ask({ kind: 'transfer', member })"
            >
              <Crown aria-hidden="true" />
              Make owner, become admin
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="canManageMember(myRole, member.role)"
              class="text-bad data-[highlighted]:bg-bad-soft"
              @select="ask({ kind: 'remove', member })"
            >
              <UserMinus aria-hidden="true" />
              Remove from team
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span v-else class="size-8" aria-hidden="true" />
      </li>
    </ul>
    <p class="text-xs text-muted-foreground">
      Admins manage editors and viewers. Only owners manage admins and owners. A team always keeps
      one {{ roleLabels.owner.toLowerCase() }}.
    </p>
    <ConfirmDialog
      v-model:open="confirmOpen"
      :title="confirmCopy.title"
      :description="confirmCopy.description"
      :confirm-label="confirmCopy.label"
      :confirm="confirm"
    />
  </section>
</template>
