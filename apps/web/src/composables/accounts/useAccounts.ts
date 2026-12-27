import {
  inject,
  ref,
  shallowRef,
  type App,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import type { AuthUser } from '@certinova/storage/supabase'
import type { Accounts } from '@/lib/accounts/accounts.ts'
import type { AuthOptions } from '@/lib/accounts/config.ts'

/** Accounts as the app sees them. Absent (null) in builds without the Supabase variables. */
export interface AccountsContext {
  /** Set once the Supabase chunk has loaded. */
  readonly accounts: ShallowRef<Accounts | null>
  readonly user: ShallowRef<AuthUser | null>
  /** True once the saved session was read. */
  readonly ready: Ref<boolean>
  readonly options: AuthOptions
  /** Loads the Supabase chunk and reads the saved session. */
  start(): Promise<Accounts>
}

const key: InjectionKey<AccountsContext> = Symbol('accounts')

export function createAccountsHost(load: () => Promise<Accounts>, options: AuthOptions) {
  const accounts = shallowRef<Accounts | null>(null)
  const user = shallowRef<AuthUser | null>(null)
  const ready = ref(false)
  let started: Promise<Accounts> | null = null

  const context: AccountsContext = {
    accounts,
    user,
    ready,
    options,
    start() {
      started ??= load().then(async (loaded) => {
        accounts.value = loaded
        await loaded.auth.ready
        user.value = loaded.auth.user.value
        loaded.auth.user.subscribe((next) => (user.value = next))
        ready.value = true
        return loaded
      })
      return started
    },
  }
  return {
    ...context,
    install(app: App): void {
      app.provide(key, context)
    },
  }
}

/** Null when this build has no accounts. */
export function useAccounts(): AccountsContext | null {
  return inject(key, null)
}

/** For screens that only exist with accounts (the routes are guarded). */
export function requireAccounts(): AccountsContext {
  const context = useAccounts()
  if (!context) throw new Error('Accounts are not configured')
  return context
}

/** Resolves with the accounts, or null when they did not load in time (offline at start). */
export async function accountsWithin(
  context: AccountsContext,
  ms: number,
): Promise<Accounts | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))
  try {
    return await Promise.race([context.start().catch(() => null), timeout])
  } finally {
    clearTimeout(timer)
  }
}
