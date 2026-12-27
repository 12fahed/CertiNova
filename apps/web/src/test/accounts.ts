import { createSignal, type WritableSignal } from '@certinova/storage'
import type { AuthUser, TeamAuth } from '@certinova/storage/supabase'
import { vi } from 'vitest'
import { createAccountsHost } from '@/composables/accounts/useAccounts.ts'
import type { Accounts } from '@/lib/accounts/accounts.ts'
import type { AuthOptions } from '@/lib/accounts/config.ts'

export const ALICE: AuthUser = {
  id: '00000000-0000-7000-8000-00000000000a',
  email: 'alice@example.com',
  name: 'Alice Rao',
  avatarUrl: null,
}

export type FakeAuth = { [K in keyof TeamAuth]: TeamAuth[K] } & {
  user: WritableSignal<AuthUser | null>
}

/** Auth that signs in and out in memory. Each method is a spy. */
export function fakeAuth(user: AuthUser | null = null): FakeAuth {
  const signal = createSignal<AuthUser | null>(user)
  return {
    user: signal,
    ready: Promise.resolve(),
    signUp: vi.fn(async () => ({ needsConfirmation: true })),
    signInWithPassword: vi.fn(async () => signal.set(ALICE)),
    sendSignInCode: vi.fn(async () => undefined),
    verifyCode: vi.fn(async () => signal.set(ALICE)),
    signInWithGoogle: vi.fn(async () => undefined),
    signOut: vi.fn(async () => signal.set(null)),
    resetPassword: vi.fn(async () => undefined),
    updatePassword: vi.fn(async () => undefined),
    dispose: vi.fn(),
  }
}

/** An accounts host over fakes. `services` holds only what a test passes. */
export function fakeAccounts(
  parts: {
    auth?: FakeAuth
    services?: Partial<Accounts['services']>
    extra?: Partial<Accounts>
  } = {},
  options: AuthOptions = { google: false, turnstileSiteKey: null },
) {
  const auth = parts.auth ?? fakeAuth()
  const accounts = {
    client: {} as Accounts['client'],
    auth,
    services: (parts.services ?? {}) as Accounts['services'],
    keepLock: vi.fn(),
    copyProject: vi.fn(),
    liveLocks: vi.fn(async () => new Map()),
    setDisplayName: vi.fn(async () => undefined),
    accessToken: vi.fn(async () => (auth.user.value ? 'test-session' : null)),
    ...parts.extra,
  } as unknown as Accounts
  const host = createAccountsHost(async () => accounts, options)
  return { host, accounts, auth }
}
