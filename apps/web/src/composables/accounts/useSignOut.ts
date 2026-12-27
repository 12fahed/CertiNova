import { inject } from 'vue'
import { useRouter } from 'vue-router'
import { sessionKey } from '@/database/session.ts'
import { hasCode } from '@/lib/errors.ts'
import { useAccounts } from './useAccounts.ts'

/** Signs out after leaving any team workspace, so no team data stays on screen. */
export function useSignOut() {
  const accounts = useAccounts()
  const session = inject(sessionKey, null)
  const router = useRouter()

  return async function signOut(): Promise<void> {
    const loaded = accounts?.accounts.value
    if (!loaded) return
    if (session?.kind.value === 'team') await session.selectPersonal()
    try {
      await loaded.auth.signOut()
    } catch (error) {
      // Offline: forget the session on this device anyway.
      if (!hasCode(error, 'offline')) throw error
      await loaded.client.auth.signOut({ scope: 'local' })
    }
    await router.push('/')
  }
}
