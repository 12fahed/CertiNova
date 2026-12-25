// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import type { OpenResult } from '@certinova/storage/web'
import { createDatabase } from '@/database/database.ts'
import DatabaseGate from './DatabaseGate.vue'

describe('DatabaseGate', () => {
  it('shows the busy screen and opens again from "Use here"', async () => {
    const takeOver = vi.fn(async (): Promise<OpenResult> => ({
      kind: 'busy',
      takeOver: async () => takeOver(),
    }))
    const database = createDatabase({ open: async () => ({ kind: 'busy', takeOver }) })
    const wrapper = mount(DatabaseGate, {
      slots: { default: () => h('p', 'app') },
      global: { plugins: [database] },
    })
    expect(wrapper.text()).toContain('Opening your projects')

    await database.start()
    await flushPromises()
    expect(wrapper.text()).toContain('CertiNova is open in another tab')
    expect(wrapper.text()).not.toContain('app')

    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(takeOver).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('Use here')
  })
})
