import { errorMessage } from '../errors.ts'

const authReasons: Record<string, string> = {
  invalid_credentials: 'Wrong email or password.',
  email_not_confirmed: 'Confirm your email first. The link is in the email we sent you.',
  user_already_exists: 'There’s already an account with this email. Sign in instead.',
  email_exists: 'There’s already an account with this email. Sign in instead.',
  weak_password: 'Choose a stronger password, at least 8 characters.',
  same_password: 'That’s your current password. Choose a new one.',
  otp_expired: 'That code is wrong or has expired. Ask for a new one.',
  otp_disabled: 'Sign-in codes are turned off. Use your password.',
  captcha_failed: 'The human check didn’t pass. Try it again.',
  email_address_invalid: 'Check the email address.',
  validation_failed: 'Check the email address and password.',
  signup_disabled: 'New accounts are turned off for now.',
  user_not_found: 'No account uses this email.',
  provider_disabled: 'This sign-in method is turned off.',
}

/** A sentence for an auth error: wrong password, unconfirmed email, rate limits, offline. */
export function authErrorMessage(error: unknown): string {
  const e = error as { code?: unknown; reason?: unknown } | null
  if (e?.code === 'offline') return 'Can’t reach CertiNova. Check your connection and try again.'
  if (e?.code === 'limit') return 'Too many attempts. Wait a minute, then try again.'
  const reason = typeof e?.reason === 'string' ? e.reason : ''
  if (reason.startsWith('auth:')) {
    const known = authReasons[reason.slice(5)]
    if (known) return known
    if (/rate_limit/.test(reason)) return 'Too many attempts. Wait a minute, then try again.'
  }
  return errorMessage(error)
}

export const MIN_PASSWORD_LENGTH = 8

export function emailProblem(email: string): string | null {
  const value = email.trim()
  if (!value) return 'Enter your email address.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    return 'Enter an email address like name@example.com.'
  return null
}

export function passwordProblem(password: string): string | null {
  if (!password) return 'Enter a password.'
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`
  }
  return null
}
