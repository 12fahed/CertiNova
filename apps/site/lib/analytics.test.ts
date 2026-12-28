import { describe, expect, it } from 'vitest'
import { analyticsHead, BEACON_SRC } from './analytics.ts'

// Built at run time so no token-like literal sits in the repository.
const token = 'f'.repeat(32)

describe('analyticsHead', () => {
  it('adds the beacon to builds with a token', () => {
    expect(analyticsHead(token, { build: true })).toEqual([
      ['script', { defer: '', src: BEACON_SRC, 'data-cf-beacon': `{"token":"${token}"}` }],
    ])
  })

  it('adds nothing in dev, even with a token', () => {
    expect(analyticsHead(token, { build: false })).toEqual([])
  })

  it.each([undefined, '', '   '])('adds nothing when the token is %j', (value) => {
    expect(analyticsHead(value, { build: true })).toEqual([])
  })

  it('trims the token', () => {
    const head = analyticsHead(` ${token} `, { build: true })
    expect(JSON.stringify(head)).toContain(`\\"token\\":\\"${token}\\"`)
  })

  it.each(['YOUR_TOKEN', 'short', 'has space in it but long enough'])(
    'fails the build on a placeholder or malformed token: %s',
    (value) => {
      expect(() => analyticsHead(value, { build: true })).toThrow('CF_WEB_ANALYTICS_TOKEN')
    },
  )

  it('loads the beacon from Cloudflare only', () => {
    expect(new URL(BEACON_SRC).host).toBe('static.cloudflareinsights.com')
  })
})
