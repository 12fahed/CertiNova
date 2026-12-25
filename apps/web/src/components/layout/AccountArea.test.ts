// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import type { AuthState, Platform } from '@/lib/capabilities.ts'
import AccountArea from './AccountArea.vue'

function render(platform: Platform, auth: AuthState) {
  const Harness = defineComponent({
    render: () => h(TooltipProvider, null, { default: () => h(AccountArea) }),
  })
  return mount(Harness, { global: { plugins: [createCapabilities({ platform, auth })] } })
}

describe('AccountArea', () => {
  it('offers a disabled "Sign in for teams" on the signed-out web app', () => {
    const button = render('web', 'signed-out')
      .findAll('button')
      .find((b) => b.text().includes('Sign in for teams'))
    expect(button?.attributes('disabled')).toBeDefined()
  })

  it('hides sign-in on desktop and says certificates cannot be verified', () => {
    const wrapper = render('desktop', 'signed-out')
    expect(wrapper.text()).not.toContain('Sign in')
    expect(wrapper.text()).toContain("can't be verified")
  })

  it('shows neither once signed in on the web', () => {
    const wrapper = render('web', 'signed-in')
    expect(wrapper.text()).not.toContain('Sign in')
    expect(wrapper.text()).not.toContain("can't be verified")
  })
})
