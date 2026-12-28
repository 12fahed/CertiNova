// The auth callback URL carries `error`, `error_code` and `error_description`. Only the codes are
// read: the description is free text that anyone can put in a link (threat model F11).

export const LINK_USED =
  'This sign-in link has expired or was already used. Sign in again to continue.'

export const CALLBACK_FALLBACK = 'Sign-in didn’t work. Sign in again to continue.'

const SAME_BROWSER =
  'Open the sign-in link in the browser where you asked for it, or sign in again here.'

// Supabase Auth error codes, then OAuth `error` values.
const MESSAGES: Readonly<Record<string, string>> = {
  otp_expired: LINK_USED,
  flow_state_expired: 'Sign-in took too long. Sign in again to continue.',
  flow_state_not_found: SAME_BROWSER,
  bad_code_verifier: SAME_BROWSER,
  bad_oauth_state: 'Google sign-in didn’t finish. Sign in again to continue.',
  bad_oauth_callback: 'Google sign-in didn’t finish. Sign in again to continue.',
  provider_email_needs_verification:
    'Confirm your email address first, then sign in again. Check your inbox.',
  email_exists: 'There’s already an account with this email. Sign in with it instead.',
  user_already_exists: 'There’s already an account with this email. Sign in with it instead.',
  identity_already_exists: 'This Google account is already linked to another account.',
  signup_disabled: 'New accounts are turned off for now.',
  provider_disabled: 'This sign-in method is turned off.',
  user_banned: 'This account can’t sign in.',
  access_denied: 'Sign-in was cancelled. Sign in again to continue.',
}

type Params = Pick<URLSearchParams, 'get'>

function known(value: string | null): string | null {
  return value && Object.hasOwn(MESSAGES, value) ? MESSAGES[value]! : null
}

/**
 * Our own sentence for an error on the callback URL (query or fragment), or null when there is
 * none. Unknown codes get a generic sentence; URL text is never shown.
 */
export function callbackErrorMessage(query: Params, hash: Params): string | null {
  for (const params of [query, hash]) {
    const code = params.get('error_code')
    const error = params.get('error')
    if (!code && !error && !params.get('error_description')) continue
    return known(code) ?? known(error) ?? CALLBACK_FALLBACK
  }
  return null
}
