// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createHashedRecipient } from '@certinova/record'
import { record } from '@/test/fixtures.ts'
import NameCheck from './NameCheck.vue'

const hidden = record({
  recipient: createHashedRecipient('Ada Lovelace', (length) => new Uint8Array(length).fill(5)),
})

describe('NameCheck', () => {
  it('confirms a matching name, ignoring case and spacing', async () => {
    const wrapper = mount(NameCheck, { props: { record: hidden } })
    await wrapper.get('input').setValue('  ada   LOVELACE ')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role=status]').text()).toContain('Matches. Awarded to ada   LOVELACE')
    expect(wrapper.emitted('matched')).toEqual([['ada   LOVELACE']])
  })

  it('says a wrong name does not match and reveals nothing', async () => {
    const wrapper = mount(NameCheck, { props: { record: hidden } })
    await wrapper.get('input').setValue('Charles Babbage')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role=status]').text()).toBe('That name doesn’t match this certificate.')
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).not.toContain('Ada')
    expect(wrapper.emitted('matched')).toBeUndefined()
  })
})
