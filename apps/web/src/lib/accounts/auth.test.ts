import { describe, expect, it } from 'vitest'
import { StorageError } from '@certinova/storage'
import { authErrorMessage, emailProblem, passwordProblem } from './auth-errors.ts'
import { callbackUrl, safeNext } from './redirect.ts'

const authError = (code: StorageError['code'], reason: string) =>
  new StorageError(code, 'raw', { reason: reason as `auth:${string}` })

describe('authErrorMessage', () => {
  it('words the common failures for people', () => {
    expect(authErrorMessage(authError('invalid', 'auth:invalid_credentials'))).toBe(
      'Wrong email or password.',
    )
    expect(authErrorMessage(authError('invalid', 'auth:email_not_confirmed'))).toMatch(
      /Confirm your email/,
    )
    expect(authErrorMessage(authError('limit', 'auth:over_email_send_rate_limit'))).toMatch(
      /Too many attempts/,
    )
    expect(authErrorMessage(new StorageError('offline', 'down'))).toMatch(/Can’t reach/)
    expect(authErrorMessage(authError('invalid', 'auth:something_new'))).toBe('raw')
  })
})

describe('form checks', () => {
  it('needs a real-looking email and 8 characters of password', () => {
    expect(emailProblem('')).toMatch(/Enter your email/)
    expect(emailProblem('nope')).toMatch(/like name@example.com/)
    expect(emailProblem(' a@b.co ')).toBeNull()
    expect(passwordProblem('')).toMatch(/Enter a password/)
    expect(passwordProblem('1234567')).toMatch(/at least 8/)
    expect(passwordProblem('12345678')).toBeNull()
  })
})

describe('redirects', () => {
  it('only goes back to paths inside the app', () => {
    expect(safeNext('/projects/1?x=2')).toBe('/projects/1?x=2')
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('/sign-in')).toBe('/')
    expect(safeNext(undefined)).toBe('/')
    expect(callbackUrl('http://localhost:5173', '/invite')).toBe(
      'http://localhost:5173/auth/callback?next=%2Finvite',
    )
    expect(callbackUrl('http://localhost:5173', '/')).toBe('http://localhost:5173/auth/callback')
  })
})
