import type { Session, User } from '@supabase/supabase-js'
import { createSignal, type Signal } from '../signal.ts'
import type { TeamClient } from './client.ts'
import { toStorageError } from './errors.ts'

export interface AuthUser {
  id: string
  email: string | null
  name: string | null
  avatarUrl: string | null
}

export type OtpType = 'email' | 'magiclink' | 'signup' | 'recovery'

/**
 * A thin layer over Supabase Auth. Errors are `StorageError`s: `reason` is `auth:<code>`
 * (for example `auth:invalid_credentials`, `auth:email_not_confirmed`), rate limits are `limit`.
 */
export interface TeamAuth {
  /** The signed-in user, or null. Restored from the saved session at start. */
  readonly user: Signal<AuthUser | null>
  /** Settles once the saved session was read. */
  readonly ready: Promise<void>
  /** `needsConfirmation`: email confirmation is on, so no session yet. */
  signUp(input: {
    email: string
    password: string
    name?: string
    captchaToken?: string
    redirectTo?: string
  }): Promise<{ needsConfirmation: boolean }>
  signInWithPassword(input: {
    email: string
    password: string
    captchaToken?: string
  }): Promise<void>
  /** One email with both a magic link and a one-time code. */
  sendSignInCode(input: {
    email: string
    captchaToken?: string
    redirectTo?: string
    createUser?: boolean
  }): Promise<void>
  verifyCode(input: { email: string; code: string; type?: OtpType }): Promise<void>
  /** Leaves the page for Google; the session is picked up on return. */
  signInWithGoogle(input?: { redirectTo?: string }): Promise<void>
  signOut(): Promise<void>
  /** Sends a recovery email. The link signs in; then call `updatePassword`. */
  resetPassword(input: { email: string; captchaToken?: string; redirectTo?: string }): Promise<void>
  updatePassword(password: string): Promise<void>
  /** Stops following auth changes. */
  dispose(): void
}

export function toAuthUser(user: User): AuthUser {
  const meta = user.user_metadata as Record<string, unknown>
  const pick = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : null)
  return {
    id: user.id,
    email: user.email ?? null,
    name: pick('full_name') ?? pick('name'),
    avatarUrl: pick('avatar_url'),
  }
}

function sameUser(a: AuthUser | null, b: AuthUser | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.id === b.id &&
      a.email === b.email &&
      a.name === b.name &&
      a.avatarUrl === b.avatarUrl)
  )
}

async function run<T extends { error: unknown }>(request: Promise<T>): Promise<T> {
  const result = await request.catch((error: unknown) => {
    throw toStorageError(error)
  })
  if (result.error) throw toStorageError(result.error)
  return result
}

type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> }

/** Drops undefined options (exactOptionalPropertyTypes). */
function optional<T extends object>(value: T): Defined<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Defined<T>
}

export function createTeamAuth(client: TeamClient): TeamAuth {
  const user = createSignal<AuthUser | null>(null)
  const apply = (session: Session | null): void => {
    const next = session ? toAuthUser(session.user) : null
    if (!sameUser(user.value, next)) user.set(next)
  }
  const { data } = client.auth.onAuthStateChange((_event, session) => apply(session))
  const ready = client.auth.getSession().then(
    ({ data: current }) => apply(current.session),
    () => apply(null),
  )

  return {
    user,
    ready,
    async signUp(input) {
      const { data: result } = await run(
        client.auth.signUp({
          email: input.email,
          password: input.password,
          options: optional({
            captchaToken: input.captchaToken,
            emailRedirectTo: input.redirectTo,
            data: input.name ? { full_name: input.name } : undefined,
          }),
        }),
      )
      return { needsConfirmation: result.session === null }
    },
    async signInWithPassword(input) {
      await run(
        client.auth.signInWithPassword({
          email: input.email,
          password: input.password,
          options: optional({ captchaToken: input.captchaToken }),
        }),
      )
    },
    async sendSignInCode(input) {
      await run(
        client.auth.signInWithOtp({
          email: input.email,
          options: optional({
            captchaToken: input.captchaToken,
            emailRedirectTo: input.redirectTo,
            shouldCreateUser: input.createUser ?? true,
          }),
        }),
      )
    },
    async verifyCode(input) {
      await run(
        client.auth.verifyOtp({
          email: input.email,
          token: input.code,
          type: input.type ?? 'email',
        }),
      )
    },
    async signInWithGoogle(input = {}) {
      await run(
        client.auth.signInWithOAuth({
          provider: 'google',
          options: optional({ redirectTo: input.redirectTo }),
        }),
      )
    },
    async signOut() {
      await run(client.auth.signOut())
    },
    async resetPassword(input) {
      await run(
        client.auth.resetPasswordForEmail(
          input.email,
          optional({ captchaToken: input.captchaToken, redirectTo: input.redirectTo }),
        ),
      )
    },
    async updatePassword(password) {
      await run(client.auth.updateUser({ password }))
    },
    dispose() {
      data.subscription.unsubscribe()
    },
  }
}
