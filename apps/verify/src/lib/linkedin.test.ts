import { describe, expect, it } from 'vitest'
import { linkedInAddUrl } from './linkedin.ts'

describe('linkedInAddUrl', () => {
  const base = {
    name: 'Introduction to Computing',
    organisation: 'Babbage Institute',
    // 2026-12-27 and 2028-01-31
    issuedOn: 20814,
    url: 'https://verify.example/#abc.def',
    certificateId: 'K7QX-2M9D',
  }

  it('fills in the certification form', () => {
    const url = new URL(linkedInAddUrl(base))
    expect(url.origin + url.pathname).toBe('https://www.linkedin.com/profile/add')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      startTask: 'CERTIFICATION_NAME',
      name: 'Introduction to Computing',
      organizationName: 'Babbage Institute',
      issueYear: '2026',
      issueMonth: '12',
      certUrl: 'https://verify.example/#abc.def',
      certId: 'K7QX-2M9D',
    })
  })

  it('adds the expiry month and encodes the fragment', () => {
    const text = linkedInAddUrl({ ...base, expiresOn: 21214 })
    const url = new URL(text)
    expect(url.searchParams.get('expirationYear')).toBe('2028')
    expect(url.searchParams.get('expirationMonth')).toBe('1')
    expect(url.hash).toBe('')
    expect(text).toContain('certUrl=https%3A%2F%2Fverify.example%2F%23abc.def')
  })
})
