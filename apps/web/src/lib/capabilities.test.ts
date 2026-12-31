import { describe, expect, it } from 'vitest'
import { capabilitiesFor, platformFromEnv } from './capabilities.ts'

describe('capabilitiesFor', () => {
  it('gives the signed-out web app sign-in and plain certificates only', () => {
    expect(capabilitiesFor('web', 'signed-out')).toEqual({
      platform: 'web',
      signedIn: false,
      signIn: true,
      teams: false,
      verifiableCertificates: false,
      plainQr: true,
      exportToFolder: false,
      systemFonts: false,
      updates: false,
    })
  })

  it('adds teams and verifiable certificates once signed in on the web', () => {
    const caps = capabilitiesFor('web', 'signed-in')
    expect(caps.signedIn).toBe(true)
    expect(caps.teams).toBe(true)
    expect(caps.verifiableCertificates).toBe(true)
    expect(caps.exportToFolder).toBe(false)
  })

  it('never offers sign-in, teams or verification on desktop', () => {
    for (const auth of ['signed-out', 'signed-in'] as const) {
      expect(capabilitiesFor('desktop', auth)).toEqual({
        platform: 'desktop',
        signedIn: false,
        signIn: false,
        teams: false,
        verifiableCertificates: false,
        plainQr: true,
        exportToFolder: true,
        systemFonts: true,
        updates: true,
      })
    }
  })

  it('hides sign-in, teams and verification on the web without accounts', () => {
    for (const auth of ['signed-out', 'signed-in'] as const) {
      expect(capabilitiesFor('web', auth, false)).toEqual({
        platform: 'web',
        signedIn: false,
        signIn: false,
        teams: false,
        verifiableCertificates: false,
        plainQr: true,
        exportToFolder: false,
        systemFonts: false,
        updates: false,
      })
    }
  })

  it('keeps verifiable certificates off without the directory', () => {
    const caps = capabilitiesFor('web', 'signed-in', true, false)
    expect(caps.teams).toBe(true)
    expect(caps.verifiableCertificates).toBe(false)
  })

  it('returns frozen flags', () => {
    expect(Object.isFrozen(capabilitiesFor('web', 'signed-out'))).toBe(true)
  })
})

describe('platformFromEnv', () => {
  it('reads only the exact desktop value', () => {
    expect(platformFromEnv('desktop')).toBe('desktop')
    expect(platformFromEnv(undefined)).toBe('web')
    expect(platformFromEnv('Desktop')).toBe('web')
    expect(platformFromEnv('web')).toBe('web')
  })
})
