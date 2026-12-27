// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import type { Accounts } from '@/lib/accounts/accounts.ts'
import { ALICE } from '@/test/accounts.ts'
import { openTeamSession } from '@/test/teams.ts'
import { createTeamWorkspace, teamWorkspaceKey } from '../teams/useTeamWorkspace.ts'
import { useDesignLock, type StudioLock } from './useDesignLock.ts'

let cleanup: (() => Promise<void>) | null = null
afterEach(async () => {
  await cleanup?.()
  cleanup = null
})

async function openStudioLock() {
  const env = await openTeamSession()
  await env.session.selectWorkspace(env.team.id)
  const keeper = { held: true, start: vi.fn(async () => undefined), stop: vi.fn(async () => {}) }
  env.accounts.keepLock = vi.fn(() => keeper) as unknown as Accounts['keepLock']
  const live = new Map<string, string>()
  env.accounts.liveLocks = vi.fn(async () => live)
  const workspace = createTeamWorkspace(env.session, env.host, { debounceMs: 10, probeMs: 30 })
  let lock: StudioLock | null = null
  const wrapper = mount(
    defineComponent({
      setup() {
        lock = useDesignLock('design-1')
        return () => h('div')
      },
    }),
    { global: { plugins: [env.host], provide: { [teamWorkspaceKey as symbol]: workspace } } },
  )
  cleanup = async () => {
    wrapper.unmount()
    workspace.dispose()
    await env.close()
  }
  await vi.waitFor(() => expect(env.services.changes.subscribe).toHaveBeenCalled())
  return { ...env, lock: lock!, live, keeper }
}

describe('useDesignLock', () => {
  it('stops editing as soon as a teammate takes the design over', async () => {
    const { lock, live, emit } = await openStudioLock()
    await lock.start()
    expect(lock.status.value).toBe('held')

    live.set('design-1', ALICE.id)
    emit({ table: 'design_locks', event: 'update', id: 'design-1' })
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(lock.status.value).toBe('held')

    live.set('design-1', 'bob')
    emit({ table: 'design_locks', event: 'update', id: 'design-1' })
    await vi.waitFor(() => expect(lock.status.value).toBe('lost'))
    expect(lock.holderName.value).toBe('Bob Iyer')
  })
})
