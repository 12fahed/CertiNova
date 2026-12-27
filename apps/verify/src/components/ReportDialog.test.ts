// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { DirectoryError, LIMITS } from '@certinova/directory-client'
import { servicesKey } from '@/composables/services.ts'
import { fakeServices, type FakeServicesOptions } from '@/test/services.ts'
import ReportDialog from './ReportDialog.vue'

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

async function open(options: FakeServicesOptions = {}) {
  const { services, report } = fakeServices(options)
  wrapper = mount(ReportDialog, {
    props: { keyId: '0011223344556677', open: true },
    attachTo: document.body,
    global: { provide: { [servicesKey as symbol]: services } },
  })
  await flushPromises()
  return { report }
}

const dialog = () => document.querySelector<HTMLElement>('[role=dialog]')!
const button = (name: string) =>
  [...dialog().querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!

async function choose(label: string, message = '') {
  const radio = [...dialog().querySelectorAll('label')].find((l) => l.textContent?.includes(label))
  radio!.querySelector('input')!.click()
  const area = dialog().querySelector('textarea')!
  area.value = message
  area.dispatchEvent(new Event('input'))
  await flushPromises()
  dialog().querySelector('form')!.dispatchEvent(new Event('submit'))
  await flushPromises()
}

describe('ReportDialog', () => {
  it('sends the reason and message with the key ID, never certificate details', async () => {
    const { report } = await open()
    expect(button('Send report').hasAttribute('disabled')).toBe(true)
    expect(dialog().querySelector('textarea')!.maxLength).toBe(LIMITS.reportMessageLength)
    await choose('Issues fake certificates', '  Looks fake  ')
    expect(report).toHaveBeenCalledWith({
      keyId: '0011223344556677',
      reason: 'fraudulent_certificates',
      message: 'Looks fake',
    })
    expect(dialog().textContent).toContain('Thank you')
  })

  it('leaves out an empty message', async () => {
    const { report } = await open()
    await choose('Spam or abuse')
    expect(report).toHaveBeenCalledWith({ keyId: '0011223344556677', reason: 'spam' })
  })

  it('explains rate limits and failures and keeps the form', async () => {
    await open({
      report: async () => {
        throw new DirectoryError(429, 'rate_limited', 'slow down', 30)
      },
    })
    await choose('Something else')
    expect(dialog().querySelector('[role=alert]')!.textContent).toBe(
      'Too many reports from this network. Try again in 30 seconds.',
    )
    expect(button('Send report')).toBeTruthy()
  })

  it('explains an offline failure', async () => {
    await open({
      report: async () => {
        throw new DirectoryError(0, 'network_error', 'offline')
      },
    })
    await choose('Something else')
    expect(dialog().querySelector('[role=alert]')!.textContent).toMatch(/Check your connection/)
  })
})
