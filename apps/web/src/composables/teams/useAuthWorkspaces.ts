import { watch } from 'vue'
import type { Session } from '@/database/session.ts'
import type { AccountsContext } from '../accounts/useAccounts.ts'

/**
 * Keeps the workspace list in step with sign-in. Signing out leaves any team for a personal
 * workspace first, so team data is never shown signed out. Call `start` after `session.init`.
 */
export function followSignIn(session: Session, accounts: AccountsContext) {
  let started = false
  const stop = watch(
    () => accounts.user.value?.id ?? null,
    async (id) => {
      if (!started) return
      if (!id && session.kind.value === 'team') await session.selectPersonal()
      try {
        await session.refreshWorkspaces()
      } catch {
        // Keeps the last list; the next change tries again.
      }
      if (!session.workspace.value) await session.selectPersonal()
      else session.invalidate()
    },
  )
  return {
    start(): void {
      started = true
    },
    stop,
  }
}
