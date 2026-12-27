// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import type { AuthState, Platform } from '@/lib/capabilities.ts'
import { ALICE, fakeAccounts, fakeAuth } from '@/test/accounts.ts'
import AccountArea from './AccountArea.vue'

async function render(platform: Platform, auth: AuthState, options: { accounts?: boolean } = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: { render: () => null } }],
  })
  await router.push('/folders/x')
  const Harness = defineComponent({
    render: () => h(TooltipProvider, null, { default: () => h(AccountArea) }),
  })
  const plugins = [
    router,
    createCapabilities({ platform, auth, accounts: options.accounts ?? true }),
  ]
  if (auth === 'signed-in') {
    const { host } = fakeAccounts({ auth: fakeAuth(ALICE) })
    await host.start()
    plugins.push(host as never)
  }
  const wrapper = mount(Harness, { global: { plugins } })
  await flushPromises()
  return wrapper
}

describe('AccountArea', () => {
  it('links "Sign in for teams" to the sign-in page, back to here after', async () => {
    const wrapper = await render('web', 'signed-out')
    const link = wrapper.findAll('a').find((a) => a.text().includes('Sign in for teams'))
    expect(link?.attributes('href')).toBe('/sign-in?next=/folders/x')
  })

  it('hides sign-in on desktop and says certificates cannot be verified', async () => {
    const wrapper = await render('desktop', 'signed-out')
    expect(wrapper.text()).not.toContain('Sign in')
    expect(wrapper.text()).toContain("can't be verified")
  })

  it('hides sign-in in web builds without accounts', async () => {
    const wrapper = await render('web', 'signed-out', { accounts: false })
    expect(wrapper.text()).not.toContain('Sign in')
  })

  it('shows the signed-in user with an account menu', async () => {
    const wrapper = await render('web', 'signed-in')
    expect(wrapper.text()).not.toContain('Sign in')
    expect(wrapper.text()).not.toContain("can't be verified")
    const menu = wrapper.get('[data-testid="account-menu"]')
    expect(menu.text()).toContain('Alice Rao')
    expect(menu.text()).toContain('alice@example.com')
  })
})
