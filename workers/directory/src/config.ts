import type { Bindings } from './bindings.ts'

export interface Config {
  readonly allowedOrigins: readonly string[]
  readonly supabaseUrl: string
  readonly supabaseAnonKey: string
  readonly jwtIssuer: string
  readonly jwksUrl: string
}

export function readConfig(env: Bindings): Config {
  const supabaseUrl = required(env.SUPABASE_URL, 'SUPABASE_URL').replace(/\/+$/, '')
  return {
    allowedOrigins: (env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    supabaseUrl,
    supabaseAnonKey: required(env.SUPABASE_ANON_KEY, 'SUPABASE_ANON_KEY'),
    jwtIssuer: env.SUPABASE_JWT_ISSUER?.trim() || `${supabaseUrl}/auth/v1`,
    jwksUrl: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
  }
}

function required(value: string | undefined, name: string): string {
  const trimmed = value?.trim()
  if (!trimmed) throw new Error(`${name} is not configured`)
  return trimmed
}
