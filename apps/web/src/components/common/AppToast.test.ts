// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { dismissToast, showToast } from '@/composables/useToast.ts'
import AppToast from './AppToast.vue'

afterEach(() => {
  dismissToast()
  vi.useRealTimers()
})

describe('AppToast', () => {
  it('shows the latest message, hides it after a while, and can be dismissed', async () => {
    vi.useFakeTimers()
    const wrapper = mount(AppToast)
    expect(wrapper.find('[data-testid=toast]').exists()).toBe(false)
    showToast('First')
    showToast('Second', 1000)
    await nextTick()
    expect(wrapper.get('[data-testid=toast]').text()).toBe('Second')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(wrapper.find('[data-testid=toast]').exists()).toBe(false)

    showToast('Third')
    await nextTick()
    await wrapper.get('button[aria-label=Dismiss]').trigger('click')
    expect(wrapper.find('[data-testid=toast]').exists()).toBe(false)
    wrapper.unmount()
  })
})
