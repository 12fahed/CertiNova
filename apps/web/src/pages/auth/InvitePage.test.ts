// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { provide } from 'vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { StorageError } from '@certinova/storage'
import type { InvitesService } from '@certinova/storage/supabase'
import { sessionKey } from '@/database/session.ts'
import { pendingInvite } from '@/lib/teams/invite-link.ts'
import { openTeamSession } from '@/test/teams.ts'
import { mountPage } from '@/test/mount.ts'
import InvitePage from './InvitePage.vue'

const TOKEN = 'invite-token-abcdefghijklmnop'
let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null
afterEach(async () => {
  wrapper?.unmount()
  await close?.()
  wrapper = null
  pendingInvite.clear()
  document.body.innerHTML = ''
})

async function visit(options: { signedIn?: boolean; invites?: Partial<InvitesService> } = {}) {
  const env = await openTeamSession()
  close = env.close
  const invites: InvitesService = {
    create: vi.fn(),
    listPending: vi.fn(),
    revoke: vi.fn(),
    preview: vi.fn(async () => ({
      teamId: 'team-new',
      teamName: 'Hill School',
      role: 'editor' as const,
      expiresAt: Date.UTC(2027, 0, 3),
      status: 'pending' as const,
    })),
    accept: vi.fn(async () => ({ teamId: 'team-new', role: 'editor' as const })),
    ...options.invites,
  }
  Object.assign(env.services, { invites })
  if (options.signedIn === false) env.auth.user.set(null)
  const mounted = await mountPage(InvitePage, {
    path: `/invite#${TOKEN}`,
    plugins: [env.host],
    provide: () => provide(sessionKey, env.session),
  })
  wrapper = mounted.wrapper
  await flushPromises()
  return { ...mounted, env, invites }
}

describe('InvitePage', () => {
  it('asks to sign in first and keeps the token on this device, out of the URL', async () => {
    const { wrapper: w, router } = await visit({ signedIn: false })
    expect(w.text()).toContain('You’re invited to a team')
    const link = w.findAll('a').find((a) => a.text() === 'Sign in')
    expect(link?.attributes('href')).toBe('/sign-in?next=/invite')
    expect(pendingInvite.get()).toBe(TOKEN)
    expect(router.currentRoute.value.hash).toBe('')
  })

  it('previews the team and role, accepts, and opens the team', async () => {
    const { wrapper: w, router, env, invites } = await visit()
    expect(w.text()).toContain('Join Hill School')
    expect(w.text()).toContain('Editor')
    await w
      .findAll('button')
      .find((b) => /Join as Editor/.test(b.text()))!
      .trigger('click')
    await flushPromises()
    expect(invites.accept).toHaveBeenCalledWith(TOKEN)
    expect(env.session.workspaceId.value).toBe('team-new')
    expect(router.currentRoute.value.path).toBe('/')
    expect(pendingInvite.get()).toBeNull()
  })

  it('explains an expired invite', async () => {
    const { wrapper: w } = await visit({
      invites: {
        preview: vi.fn(async () => ({
          teamId: 'team-new',
          teamName: 'Hill School',
          role: 'viewer' as const,
          expiresAt: 0,
          status: 'expired' as const,
        })),
      },
    })
    expect(w.get('[role="alert"]').text()).toMatch(/expired/)
    expect(w.text()).not.toContain('Join as')
  })

  it('says when the person is already in the team', async () => {
    const { wrapper: w } = await visit({
      invites: {
        accept: vi.fn(async () => {
          throw new StorageError('conflict', 'x', { reason: 'already_member' })
        }),
      },
    })
    await w
      .findAll('button')
      .find((b) => /Join as/.test(b.text()))!
      .trigger('click')
    await flushPromises()
    expect(w.text()).toContain('You’re already in this team.')
  })
})
