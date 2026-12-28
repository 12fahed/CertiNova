import { describe, expect, it } from 'vitest'
import { CALLBACK_FALLBACK, LINK_USED, callbackErrorMessage } from './callback-errors.ts'

const params = (text: string) => new URLSearchParams(text)
const none = params('')

describe('callbackErrorMessage', () => {
  it('is null without an error', () => {
    expect(callbackErrorMessage(params('code=abc&next=/teams'), none)).toBeNull()
  })

  it('maps Supabase error codes before the OAuth error', () => {
    expect(
      callbackErrorMessage(
        params(
          'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid',
        ),
        none,
      ),
    ).toBe(LINK_USED)
    expect(callbackErrorMessage(params('error=access_denied'), none)).toBe(
      'Sign-in was cancelled. Sign in again to continue.',
    )
    expect(
      callbackErrorMessage(none, params('error=server_error&error_code=signup_disabled')),
    ).toBe('New accounts are turned off for now.')
  })

  it('never returns text from the URL', () => {
    const crafted = 'Your+account+is+locked.+Call+0100+to+unlock'
    for (const query of [
      `error_description=${crafted}`,
      `error=server_error&error_description=${crafted}`,
      `error=x&error_code=toString&error_description=${crafted}`,
    ]) {
      const message = callbackErrorMessage(params(query), none)
      expect(message).toBe(CALLBACK_FALLBACK)
      expect(callbackErrorMessage(none, params(query))).toBe(CALLBACK_FALLBACK)
    }
  })
})
