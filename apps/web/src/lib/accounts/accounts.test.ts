import { createSignal } from '@certinova/storage'
import type { AuthUser, TeamAuth } from '@certinova/storage/supabase'
import { describe, expect, it } from 'vitest'
import type { AuthState } from '../capabilities.ts'
import { followAuthState } from './accounts.ts'

describe('followAuthState', () => {
  it('mirrors the user into the auth state until stopped', () => {
    const user = createSignal<AuthUser | null>(null)
    const target: { value: AuthState } = { value: 'signed-in' }
    const stop = followAuthState({ user } as unknown as TeamAuth, target)
    expect(target.value).toBe('signed-out')
    user.set({ id: 'u', email: 'a@b.c', name: null, avatarUrl: null })
    expect(target.value).toBe('signed-in')
    stop()
    user.set(null)
    expect(target.value).toBe('signed-in')
  })
})
