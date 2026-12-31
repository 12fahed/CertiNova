// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, provide } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { StorageError } from '@certinova/storage'
import type { AccountService, AccountTeam } from '@certinova/storage/supabase'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import { signingServicesPlugin } from '@/composables/signing/useSigningServices.ts'
import { dismissToast, useToast } from '@/composables/useToast.ts'
import { sessionKey, type Session } from '@/database/session.ts'
import { ALICE, fakeAccounts, fakeAuth } from '@/test/accounts.ts'
import DeleteAccountSection from './DeleteAccountSection.vue'

const SOLO: AccountTeam = { id: 't-solo', name: 'Alice Rao', outcome: 'delete' }
const SHARED: AccountTeam = { id: 't-shared', name: 'Robotics', outcome: 'leave' }

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  dismissToast()
  document.body.innerHTML = ''
})

async function render(teams: AccountTeam[], deleteAccount = vi.fn(async () => undefined)) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: { render: () => null } }],
  })
  await router.push('/settings')
  const account: AccountService = { deletionCheck: vi.fn(async () => teams), deleteAccount }
  const signOut = vi.fn(async () => ({ error: null }))
  const { host } = fakeAccounts({
    auth: fakeAuth(ALICE),
    services: { account },
    extra: { client: { auth: { signOut } } as never },
  })
  await host.start()
  const session = {
    kind: computed(() => 'team' as const),
    selectPersonal: vi.fn(async () => undefined),
    selectWorkspace: vi.fn(async () => undefined),
  }
  const keyStore = { get: vi.fn(), create: vi.fn(), delete: vi.fn(async () => undefined) }
  const Harness = defineComponent({
    setup() {
      provide(sessionKey, session as unknown as Session)
      return () => h(TooltipProvider, null, { default: () => h(DeleteAccountSection) })
    },
  })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      plugins: [
        router,
        host as never,
        signingServicesPlugin({
          directory: null,
          revocations: null,
          keyStore,
          ed25519: async () => true,
        }),
      ],
    },
  })
  await flushPromises()
  return { router, account, session, keyStore, signOut }
}

const button = (label: string) => {
  const found = [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!found) throw new Error(`No button ${label}`)
  return found
}

async function typeEmail(email: string): Promise<void> {
  const input = document.body.querySelector<HTMLInputElement>('[role=alertdialog] input')!
  input.value = email
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

describe('DeleteAccountSection', () => {
  it('blocks deletion while the account is the only owner of a shared team', async () => {
    const { router, session } = await render([SOLO, { ...SHARED, outcome: 'blocks' }])
    const blocking = wrapper!.get('[data-testid=blocking-teams]')
    expect(blocking.text()).toContain('You’re the only owner of a team with other members.')
    expect(blocking.text()).toContain('Robotics')
    expect(wrapper!.text()).toContain('Deleted with your account: Alice Rao.')
    expect(button('Delete account…').disabled).toBe(true)

    button('Open members').click()
    await flushPromises()
    expect(session.selectWorkspace).toHaveBeenCalledWith('t-shared')
    expect(router.currentRoute.value.path).toBe('/members')
  })

  it('says the personal workspace stays and links to Your data', async () => {
    await render([SOLO])
    expect(wrapper!.text()).toContain('Your personal workspace stays on this device.')
    expect(wrapper!.find('a[href="/your-data"]').exists()).toBe(true)
  })

  it('deletes after the email is typed, signs out here and opens the personal workspace', async () => {
    const { router, account, session, keyStore, signOut } = await render([SOLO, SHARED])
    expect(wrapper!.text()).toContain('You’ll leave: Robotics.')
    button('Delete account…').click()
    await flushPromises()
    expect(button('Delete account').disabled).toBe(true)
    await typeEmail('someone@example.test')
    expect(button('Delete account').disabled).toBe(true)
    await typeEmail(ALICE.email!)
    button('Delete account').click()
    await flushPromises()

    expect(account.deleteAccount).toHaveBeenCalledOnce()
    expect(keyStore.delete.mock.calls).toEqual([
      [ALICE.id, 't-solo'],
      [ALICE.id, 't-shared'],
    ])
    expect(session.selectPersonal).toHaveBeenCalled()
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(router.currentRoute.value.path).toBe('/')
    expect(useToast().toast.value?.message).toBe(
      'Your account is deleted. Your personal workspace is still on this device.',
    )
  })

  it('shows why when a team became blocking in the meantime', async () => {
    const refused = new StorageError('conflict', 'Hand over your shared teams first', {
      reason: 'owns_shared_teams',
      detail: '[{"id":"t-shared","name":"Robotics"}]',
    })
    const { account, signOut } = await render(
      [SOLO, SHARED],
      vi.fn(async () => {
        throw refused
      }),
    )
    button('Delete account…').click()
    await flushPromises()
    await typeEmail(ALICE.email!)
    button('Delete account').click()
    await flushPromises()
    expect(document.body.querySelector('[role=alertdialog] [role=alert]')?.textContent).toBe(
      'You’re the only owner of a team with other members. Make someone else an owner, or delete the team, first.',
    )
    expect(account.deletionCheck).toHaveBeenCalledTimes(2)
    expect(signOut).not.toHaveBeenCalled()
  })
})
