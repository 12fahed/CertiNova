import { describe, expect, it } from 'vitest'
import { accountsConfigFrom, authOptionsFrom } from './config.ts'

describe('accountsConfigFrom', () => {
  it('needs both the URL and the anon key', () => {
    expect(accountsConfigFrom({})).toBeNull()
    expect(accountsConfigFrom({ VITE_SUPABASE_URL: 'http://x' })).toBeNull()
    expect(accountsConfigFrom({ VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(accountsConfigFrom({ VITE_SUPABASE_URL: ' ', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(
      accountsConfigFrom({ VITE_SUPABASE_URL: 'http://x ', VITE_SUPABASE_ANON_KEY: 'k' }),
    ).toEqual({ url: 'http://x', anonKey: 'k' })
  })
})

describe('authOptionsFrom', () => {
  it('turns Google on only for "true" and keeps a set Turnstile key', () => {
    expect(authOptionsFrom({})).toEqual({ google: false, turnstileSiteKey: null })
    expect(authOptionsFrom({ VITE_AUTH_GOOGLE: 'yes', VITE_TURNSTILE_SITE_KEY: ' ' })).toEqual({
      google: false,
      turnstileSiteKey: null,
    })
    expect(authOptionsFrom({ VITE_AUTH_GOOGLE: 'true', VITE_TURNSTILE_SITE_KEY: '0x4' })).toEqual({
      google: true,
      turnstileSiteKey: '0x4',
    })
  })
})
