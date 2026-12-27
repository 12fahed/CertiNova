export interface AccountsConfig {
  url: string
  anonKey: string
}

export interface AccountsEnv {
  VITE_SUPABASE_URL?: string | undefined
  VITE_SUPABASE_ANON_KEY?: string | undefined
  VITE_AUTH_GOOGLE?: string | undefined
  VITE_TURNSTILE_SITE_KEY?: string | undefined
}

/** Sign-in options on top of email: Google, and the Turnstile check. */
export interface AuthOptions {
  google: boolean
  /** Null: no human check. */
  turnstileSiteKey: string | null
}

/** Null when either variable is missing: the app then runs signed out, with sign-in hidden. */
export function accountsConfigFrom(env: AccountsEnv): AccountsConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim()
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
  return url && anonKey ? { url, anonKey } : null
}

export function authOptionsFrom(env: AccountsEnv): AuthOptions {
  return {
    google: env.VITE_AUTH_GOOGLE?.trim() === 'true',
    turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY?.trim() || null,
  }
}
