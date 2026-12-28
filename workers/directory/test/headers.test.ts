import { describe, expect, it } from 'vitest'
import { DEFAULT_HEADERS } from '../src/app.ts'
import { createHarness } from './harness.ts'

describe('security headers', () => {
  it('sends nosniff, a deny-all CSP and no referrer on API responses and errors', async () => {
    const h = await createHarness()
    for (const path of ['/health', '/v1/keys/0000000000000000', '/nope']) {
      const response = await h.request(path)
      for (const [name, value] of Object.entries(DEFAULT_HEADERS)) {
        expect(response.headers.get(name), `${path} ${name}`).toBe(value)
      }
    }
  })

  it('adds them to the refused admin page too', async () => {
    const h = await createHarness()
    const response = await h.request('/admin')
    expect(response.status).toBe(403)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })
})
