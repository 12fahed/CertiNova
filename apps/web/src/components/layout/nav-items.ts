import type { Component } from 'vue'
import { computed, type ComputedRef } from 'vue'
import { Database, House, KeyRound, Settings, Users } from '@lucide/vue'
import { useTeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'

export interface NavItem {
  label: string
  to: string
  icon: Component
  /** Match only this exact path. */
  exact?: boolean
}

export const primaryNav: readonly NavItem[] = [
  { label: 'Home', to: '/', icon: House, exact: true },
  { label: 'Settings', to: '/settings', icon: Settings },
  { label: 'Your data', to: '/your-data', icon: Database },
]

export const membersNav: NavItem = { label: 'Members', to: '/members', icon: Users }
export const signingNav: NavItem = { label: 'Signing', to: '/signing', icon: KeyRound }

/** The main entries, with Members and Signing while a team is open. */
export function useNavItems(): ComputedRef<readonly NavItem[]> {
  const team = useTeamWorkspace()
  return computed(() =>
    team?.team.value
      ? [primaryNav[0]!, membersNav, signingNav, ...primaryNav.slice(1)]
      : primaryNav,
  )
}
