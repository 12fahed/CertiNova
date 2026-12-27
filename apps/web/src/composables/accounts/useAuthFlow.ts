import { computed, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Accounts } from '@/lib/accounts/accounts.ts'
import { authErrorMessage } from '@/lib/accounts/auth-errors.ts'
import { callbackUrl, safeNext } from '@/lib/accounts/redirect.ts'
import { requireAccounts } from './useAccounts.ts'

/** One submit at a time, with a friendly error when it fails. */
export interface AuthAction {
  readonly pending: Ref<boolean>
  readonly problem: Ref<string | null>
  run(work: (accounts: Accounts) => Promise<void>): Promise<boolean>
}

/** Shared by the auth screens: the accounts, where to go after, and submit handling. */
export function useAuthFlow() {
  const context = requireAccounts()
  const route = useRoute()
  const router = useRouter()
  const next = computed(() => safeNext(route.query['next']))
  const pending = ref(false)
  const problem = ref<string | null>(null)

  const action: AuthAction = {
    pending,
    problem,
    async run(work) {
      if (pending.value) return false
      pending.value = true
      problem.value = null
      try {
        await work(await context.start())
        return true
      } catch (error) {
        problem.value = authErrorMessage(error)
        return false
      } finally {
        pending.value = false
      }
    },
  }

  return {
    context,
    options: context.options,
    next,
    action,
    /** Links between auth screens keep `next`. */
    withNext: (path: string) => (next.value === '/' ? path : { path, query: { next: next.value } }),
    /** Where email links and Google return to. */
    redirectTo: () => callbackUrl(window.location.origin, next.value),
    finish: () => router.replace(next.value),
  }
}
