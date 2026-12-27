<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronsUpDown, Info, LogIn, LogOut, Settings } from '@lucide/vue'
import MemberAvatar from '@/components/teams/MemberAvatar.vue'
import RoleBadge from '@/components/teams/RoleBadge.vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu/index.ts'
import { useAccounts } from '@/composables/accounts/useAccounts.ts'
import { useSignOut } from '@/composables/accounts/useSignOut.ts'
import { useTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'
import { useCapabilities } from '@/composables/useCapabilities.ts'
import { cn } from '@/lib/utils.ts'

const capabilities = useCapabilities()
const accounts = useAccounts()
const team = useTeamWorkspace()
const route = useRoute()
const signOut = useSignOut()

const user = computed(() => accounts?.user.value ?? null)
const signInTo = computed(() =>
  route.fullPath === '/' ? '/sign-in' : { path: '/sign-in', query: { next: route.fullPath } },
)
const role = computed(() => team?.team.value?.role ?? null)
const connection = computed(() => {
  if (!team?.team.value) return null
  if (team.offline.value) return { text: 'Offline · read-only', tone: 'bg-warn' }
  if (team.connection.value === 'connecting') return { text: 'Connecting…', tone: 'bg-icon-muted' }
  return { text: 'Live with your team', tone: 'bg-good' }
})
</script>

<template>
  <div class="flex flex-col gap-2.5 border-t border-hairline px-2.5 pt-3">
    <template v-if="capabilities.signIn && !capabilities.signedIn">
      <p class="text-xs text-muted-foreground">
        Your work stays on this device. Sign in to work with a team and issue verifiable
        certificates.
      </p>
      <Button variant="outline" class="w-full" as-child>
        <RouterLink :to="signInTo">
          <LogIn aria-hidden="true" />
          Sign in for teams
        </RouterLink>
      </Button>
    </template>
    <template v-else-if="capabilities.signedIn && user">
      <p v-if="connection" class="flex items-center gap-2 text-[13px] text-ink-soft">
        <span :class="cn('size-2 rounded-full', connection.tone)" aria-hidden="true" />
        {{ connection.text }}
      </p>
      <DropdownMenu>
        <DropdownMenuTrigger
          class="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left hover:bg-sidebar-active"
          data-testid="account-menu"
        >
          <MemberAvatar :name="user.name" :email="user.email" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-[13px] font-medium">{{ user.name || user.email }}</span>
            <span v-if="user.name" class="truncate text-xs text-muted-foreground">
              {{ user.email }}
            </span>
          </span>
          <RoleBadge v-if="role" :role="role" />
          <ChevronsUpDown class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="sr-only">Account menu</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" class="w-60">
          <DropdownMenuLabel class="flex flex-col">
            <span class="truncate">{{ user.name || 'Signed in' }}</span>
            <span class="truncate text-xs font-normal text-muted-foreground">{{ user.email }}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem as-child>
            <RouterLink to="/settings#account">
              <Settings aria-hidden="true" />
              Account settings
            </RouterLink>
          </DropdownMenuItem>
          <DropdownMenuItem @select="signOut()">
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </template>
    <p
      v-else-if="!capabilities.verifiableCertificates"
      class="flex gap-2 rounded-lg bg-info-soft p-2.5 text-xs text-info"
    >
      <Info class="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>
        Certificates made here can't be verified. Use the CertiNova website for verifiable
        certificates.
      </span>
    </p>
  </div>
</template>
