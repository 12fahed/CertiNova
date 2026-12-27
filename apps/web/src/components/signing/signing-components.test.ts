// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { DirectoryError, type TeamDomain, type TeamKey } from '@certinova/directory-client'
import { createDeviceKeyStore, memoryKeyRecords } from '@/lib/signing/device-key-store.ts'
import type { DeviceKeyState } from '@/lib/signing/key-state.ts'
import { dayToIso, formatDayNumber, todayNumber } from '@/lib/signing/days.ts'
import DeviceSigningPanel from './DeviceSigningPanel.vue'
import DomainsPanel from './DomainsPanel.vue'
import IssuerSummary from './IssuerSummary.vue'
import PublishedDesignsPanel from './PublishedDesignsPanel.vue'
import TeamKeysTable from './TeamKeysTable.vue'

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const buttonIn = (root: ParentNode, label: string | RegExp) => {
  const found = [...root.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
  )
  if (!found) throw new Error(`No button ${label}`)
  return found
}
const click = async (label: string | RegExp) => {
  buttonIn(document.body, label).click()
  await flushPromises()
}

const key = (patch: Partial<TeamKey> = {}): TeamKey => ({
  keyId: 'ab'.repeat(8),
  publicKey: 'x',
  label: 'Office laptop',
  status: 'active',
  createdAt: new Date(Date.UTC(2026, 11, 1)).toISOString(),
  createdBy: 'bob',
  retiredAt: null,
  compromisedFrom: null,
  ...patch,
})

describe('DeviceSigningPanel', () => {
  const mountPanel = (state: DeviceKeyState, canSign = true) => {
    const setUp = vi.fn(async () => undefined)
    const replace = vi.fn(async () => undefined)
    wrapper = mount(DeviceSigningPanel, {
      attachTo: document.body,
      props: { state, canSign, defaultLabel: 'Chrome on Linux', setUp, replace },
    })
    return { setUp, replace }
  }

  it('sets up signing with an editable label', async () => {
    const { setUp } = mountPanel({ status: 'none' })
    expect(wrapper!.text()).toContain('Not set up')
    expect(wrapper!.text()).toContain('there is no export or backup')
    const input = wrapper!.get('input')
    expect(wrapper!.get(`label[for="${input.attributes('id')}"]`).text()).toBe(
      'Name of this device',
    )
    expect((input.element as HTMLInputElement).value).toBe('Chrome on Linux')
    await input.setValue('Front desk PC')
    await wrapper!.get('form').trigger('submit')
    await flushPromises()
    expect(setUp).toHaveBeenCalledWith('Front desk PC')
    expect(wrapper!.get('[role=status]').text()).toBe('Signing is set up on this device.')
  })

  it('shows the error and the states, and asks retired keys to set up again', async () => {
    const local = await createDeviceKeyStore(memoryKeyRecords()).create('u', 't', 'Laptop')
    const { setUp, replace } = mountPanel({ status: 'unregistered', local })
    setUp.mockRejectedValueOnce(new DirectoryError(400, 'proof_expired', 'x'))
    await wrapper!.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper!.get('[role=alert]').text()).toMatch(/clock/)

    await wrapper!.setProps({
      state: { status: 'retired', local, remote: key({ keyId: local.keyId, status: 'retired' }) },
    })
    expect(buttonIn(wrapper!.element, /Set up a new key/)).toBeTruthy()
    await wrapper!.get('form').trigger('submit')
    expect(replace).toHaveBeenCalled()

    await wrapper!.setProps({
      state: { status: 'active', local, remote: key({ keyId: local.keyId }) },
    })
    expect(wrapper!.text()).toContain('Active')
    expect(wrapper!.find('form').exists()).toBe(false)

    await wrapper!.setProps({ state: { status: 'unsupported' } })
    expect(wrapper!.text()).toContain('Use a current Chrome, Edge, Firefox or Safari')
    expect(wrapper!.find('form').exists()).toBe(false)
  })
})

describe('TeamKeysTable', () => {
  const mountTable = (keys: TeamKey[], canManage = true) => {
    const retire = vi.fn(async () => undefined)
    const compromise = vi.fn(async () => undefined)
    wrapper = mount(TeamKeysTable, {
      attachTo: document.body,
      props: {
        keys,
        myKeyId: keys[0]?.keyId ?? null,
        canManage,
        memberName: (id: string) => (id === 'bob' ? 'Bob Iyer' : 'A teammate'),
        retire,
        compromise,
      },
    })
    return { retire, compromise }
  }

  it('lists label, key ID, creator, date and status', () => {
    mountTable([
      key(),
      key({ keyId: 'cd'.repeat(8), status: 'compromised', compromisedFrom: 20_400 }),
    ])
    const text = wrapper!.get('[data-testid=team-keys]').text()
    expect(text).toContain('Office laptop')
    expect(text).toContain('(this device)')
    expect(text).toContain('abababababababab')
    expect(text).toContain('by Bob Iyer')
    expect(text).toContain('Compromised')
    expect(text).toContain(`from ${formatDayNumber(20_400)}`)
  })

  it('retires after a confirm', async () => {
    const { retire } = mountTable([key()])
    await click('Retire')
    expect(document.body.textContent).toContain('Certificates it already signed stay valid.')
    await click('Retire key')
    expect(retire).toHaveBeenCalledWith('ab'.repeat(8))
  })

  it('marks compromised from a day that can only move earlier', async () => {
    const { compromise } = mountTable([key()])
    await click('Mark compromised')
    expect(document.body.textContent).toContain('on or after the day you pick show as not valid')
    const input = document.body.querySelector<HTMLInputElement>('input[type=date]')!
    expect(input.value).toBe(dayToIso(todayNumber()))
    expect(input.max).toBe(dayToIso(todayNumber()))
    input.value = dayToIso(todayNumber() + 2)
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(document.body.textContent).toContain('The date can’t be after today.')
    input.value = dayToIso(todayNumber() - 3)
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    await click(/^Mark compromised from/)
    expect(compromise).toHaveBeenCalledWith('ab'.repeat(8), todayNumber() - 3)
  })

  it('caps the date at the current one for compromised keys', async () => {
    mountTable([key({ status: 'compromised', compromisedFrom: 20_000 })])
    await click('Move date earlier')
    const input = document.body.querySelector<HTMLInputElement>('input[type=date]')!
    expect(input.max).toBe(dayToIso(20_000))
    input.value = dayToIso(20_001)
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(document.body.textContent).toContain('The date can only move earlier than')
  })

  it('hides actions from people who cannot manage keys', () => {
    mountTable([key()], false)
    expect(wrapper!.findAll('button')).toHaveLength(0)
  })
})

describe('DomainsPanel', () => {
  const pending: TeamDomain = {
    domain: 'riverside.edu',
    status: 'pending',
    record: { type: 'TXT', name: '_certinova.riverside.edu', value: 'certinova-verify=abc' },
    createdAt: '',
    verifiedAt: null,
    lastCheckedAt: null,
  }

  it('adds a domain, shows the TXT record with copy buttons, checks and removes', async () => {
    const add = vi.fn(async () => undefined)
    const check = vi.fn(async () => {
      throw new DirectoryError(429, 'check_too_soon', 'x', 21)
    })
    const remove = vi.fn(async () => undefined)
    wrapper = mount(DomainsPanel, {
      attachTo: document.body,
      props: { domains: [pending], canManage: true, add, check, remove },
    })
    const input = wrapper.get('input')
    expect(wrapper.get(`label[for="${input.attributes('id')}"]`).text()).toBe('Domain')
    await input.setValue('example.edu')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(add).toHaveBeenCalledWith('example.edu')

    expect(wrapper.get('[data-testid=txt-name]').text()).toBe('_certinova.riverside.edu')
    expect(wrapper.get('[data-testid=txt-value]').text()).toBe('certinova-verify=abc')
    expect(wrapper.find('[aria-label="Copy record name"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Copy record value"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Add a TXT record with the name and value below.')
    expect(wrapper.text()).toContain('Waiting for the record')

    await click('Check now')
    expect(check).toHaveBeenCalledWith('riverside.edu')
    expect(wrapper.text()).toContain('Try again in 21 seconds.')

    await click('Remove')
    await click('Remove domain')
    expect(remove).toHaveBeenCalledWith('riverside.edu')
  })

  it('shows add errors and verified domains without instructions', async () => {
    const add = vi.fn(async () => {
      throw new DirectoryError(400, 'domain_invalid', 'x')
    })
    wrapper = mount(DomainsPanel, {
      attachTo: document.body,
      props: {
        domains: [{ ...pending, status: 'verified', verifiedAt: new Date(0).toISOString() }],
        canManage: true,
        add,
        check: vi.fn(),
        remove: vi.fn(),
      },
    })
    await wrapper.get('input').setValue('https://x')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role=alert]').text()).toMatch(/without https/)
    expect(wrapper.text()).toContain('Verified')
    expect(wrapper.find('[data-testid=txt-name]').exists()).toBe(false)
  })
})

describe('PublishedDesignsPanel and IssuerSummary', () => {
  it('lists designs with the team limit and deletes after a confirm', async () => {
    const remove = vi.fn(async () => undefined)
    wrapper = mount(PublishedDesignsPanel, {
      attachTo: document.body,
      props: {
        designs: [
          {
            hash: '1'.repeat(32),
            size: 2048,
            createdAt: new Date(0).toISOString(),
            createdBy: 'bob',
          },
        ],
        failure: null,
        canManage: true,
        memberName: () => 'Bob Iyer',
        remove,
      },
    })
    expect(wrapper.get('[data-testid=design-count]').text()).toBe('1 of 25')
    expect(wrapper.text()).toContain('2 KB')
    await click('Delete')
    await click('Delete design')
    expect(remove).toHaveBeenCalledWith('1'.repeat(32))
  })

  it('shows editors the issuer read-only', () => {
    wrapper = mount(IssuerSummary, {
      props: {
        name: 'Riverside Institute',
        domains: [
          {
            domain: 'riverside.edu',
            status: 'verified',
            record: { type: 'TXT', name: '', value: '' },
            createdAt: '',
            verifiedAt: '',
            lastCheckedAt: '',
          },
        ],
        activeKeys: 2,
      },
    })
    const text = wrapper.text()
    expect(text).toContain('Riverside Institute')
    expect(text).toContain('riverside.edu')
    expect(text).toContain('2 active keys')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})
