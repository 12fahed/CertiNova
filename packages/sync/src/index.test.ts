import { describe, expect, it } from 'vitest'
import { initialSyncStatus } from './index.ts'

describe('initialSyncStatus', () => {
  it('stays disabled until Supabase is configured', () => {
    expect(initialSyncStatus({})).toBe('disabled')
    expect(
      initialSyncStatus({ supabaseUrl: 'http://localhost:54321', supabaseAnonKey: 'key' }),
    ).toBe('idle')
  })
})
