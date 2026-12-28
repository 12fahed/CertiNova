// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createHashedRecipient } from '@certinova/record'
import { servicesKey } from '@/composables/services.ts'
import { TODAY, fakeDirectory, keyInfo, signed, stranger } from '@/test/fixtures.ts'
import { fakeServices, type FakeServicesOptions } from '@/test/services.ts'
import App from './App.vue'

let wrapper: VueWrapper | null = null

beforeEach(() => {
  history.replaceState(null, '', '/')
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

async function visit(fragment: string | null, options: FakeServicesOptions = {}) {
  if (fragment) history.replaceState(null, '', `/#${fragment}`)
  const { services, report } = fakeServices(options)
  wrapper = mount(App, {
    attachTo: document.body,
    global: { provide: { [servicesKey as symbol]: services } },
  })
  await flushPromises()
  return { wrapper, report }
}

async function paste(text: string) {
  const input = wrapper!.get<HTMLInputElement>('input[inputmode=url]')
  await input.setValue(text)
  input.element.form!.dispatchEvent(new Event('submit'))
}

const status = () => wrapper!.get('[data-testid=status-card]')

describe('the verify page', () => {
  it('shows the landing page and the three inputs without a fragment', async () => {
    await visit(null)
    expect(wrapper!.get('h1').text()).toBe('Check a certificate')
    expect(wrapper!.text()).toContain('Scan QR with camera')
    expect(wrapper!.text()).toContain('Upload PDF or image')
    expect(wrapper!.text()).toContain('Paste a verify link')
    expect(wrapper!.find('[data-testid=status-card]').exists()).toBe(false)
  })

  it('verifies a certificate from the link and offers LinkedIn, copy and report', async () => {
    const { fragment } = await signed({ expiresOn: TODAY + 400 })
    await visit(fragment)
    expect(status().attributes('data-status')).toBe('verified')
    expect(status().text()).toContain('Certificate verified')
    expect(wrapper!.get('[data-testid=awarded-to]').text()).toBe('Awarded to Ada Lovelace')
    const details = wrapper!.get('[data-testid=details]').text()
    expect(details).toContain('Introduction to Computing')
    expect(details).toContain('Analytical Engines')
    expect(details).toContain('Babbage Institute')
    expect(details).toContain('babbage.example')
    const linkedIn = wrapper!.get('a[href^="https://www.linkedin.com/"]')
    expect(new URL(linkedIn.attributes('href')!).searchParams.get('certUrl')).toBe(
      `${location.origin}/#${fragment}`,
    )
    expect(wrapper!.text()).toContain('Copy link')
    expect(wrapper!.text()).toContain('Report this issuer')
    expect(document.activeElement?.id).toBe('result-heading')
  })

  it('never offers LinkedIn for samples, and hides details it cannot confirm', async () => {
    const { fragment } = await signed({ sample: true }, stranger)
    await visit(fragment)
    expect(status().attributes('data-status')).toBe('sample')
    expect(status().text()).toContain('This is a sample, not a real certificate')
    expect(wrapper!.find('a[href^="https://www.linkedin.com/"]').exists()).toBe(false)
    expect(wrapper!.find('[data-testid=awarded-to]').exists()).toBe(false)
    expect(wrapper!.text()).toContain('not confirmed')
    expect(wrapper!.text()).not.toContain('Report this issuer')
  })

  it('warns about a key reported compromised later, without LinkedIn', async () => {
    const { fragment } = await signed({ issuedOn: TODAY - 10 })
    const { directory } = fakeDirectory({
      keys: [keyInfo({ status: 'compromised', compromisedFrom: TODAY - 2 })],
    })
    await visit(fragment, { directory })
    expect(status().attributes('data-status')).toBe('key_reported')
    expect(status().text()).toContain('Signing key reported compromised')
    expect(status().text()).toContain(
      'This signing key was later reported compromised. Certificates it signed can’t be fully trusted, even ones dated earlier.',
    )
    expect(status().text()).not.toContain('Certificate verified')
    expect(wrapper!.find('a[href^="https://www.linkedin.com/"]').exists()).toBe(false)
  })

  it('asks for the name of a privacy-mode certificate', async () => {
    const recipient = createHashedRecipient('Ada Lovelace', (n) => new Uint8Array(n).fill(9))
    const { fragment } = await signed({ recipient })
    await visit(fragment)
    expect(wrapper!.get('[data-testid=awarded-to]').text()).toContain('name is hidden')
    const check = wrapper!.get('[data-testid=name-check]')
    await check.get('input').setValue('Ada Lovelace')
    await check.get('form').trigger('submit')
    expect(wrapper!.get('[data-testid=awarded-to]').text()).toBe('Awarded to Ada Lovelace')
  })

  it('shows a broken link with its error code', async () => {
    await visit('abc')
    expect(status().attributes('data-status')).toBe('invalid')
    expect(status().text()).toContain('This link is broken')
    expect(status().get('details').text()).toContain('url_malformed')
    expect(wrapper!.find('[data-testid=details]').exists()).toBe(false)
  })

  it('offers a retry when the directory is offline', async () => {
    const { fragment } = await signed()
    let down = true
    const { directory } = fakeDirectory()
    await visit(fragment, {
      directory: {
        lookupKey: (id) =>
          down ? Promise.reject(new TypeError('offline')) : directory.lookupKey(id),
        revocationList: (id) => directory.revocationList(id),
      },
    })
    expect(status().attributes('data-status')).toBe('unavailable')
    expect(status().text()).toContain('doesn’t mean the certificate is invalid')
    const details = wrapper!.get('[data-testid=details]').text()
    expect(details).toContain('Not checked yet')
    expect(details).not.toContain('Not in the CertiNova directory')
    down = false
    await status().get('button').trigger('click')
    await flushPromises()
    expect(status().attributes('data-status')).toBe('verified')
  })

  it('checks a pasted link and puts it in the address bar', async () => {
    const { fragment } = await signed()
    await visit(null)
    await paste(`https://elsewhere.example/#${fragment}`)
    await flushPromises()
    expect(location.hash).toBe(`#${fragment}`)
    expect(status().attributes('data-status')).toBe('verified')
  })

  it('refuses pasted text that is not a verify link', async () => {
    await visit(null)
    await paste('https://example.com/page')
    await flushPromises()
    expect(wrapper!.get('[data-testid=input-problem]').text()).toMatch(/whole verify link/)
    expect(location.hash).toBe('')
  })

  it('follows changes of the fragment', async () => {
    const { fragment } = await signed()
    await visit(null)
    location.hash = `#${fragment}`
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await flushPromises()
    expect(status().attributes('data-status')).toBe('verified')
  })
})
