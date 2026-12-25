import type { Component } from 'vue'
import { Database, House, Settings } from '@lucide/vue'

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
