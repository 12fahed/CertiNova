// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { StorageError } from '@certinova/storage'
import { fakeAccounts, fakeAuth } from '@/test/accounts.ts'
import { mountPage } from '@/test/mount.ts'
import AuthCallbackPage from './AuthCallbackPage.vue'
import ForgotPasswordPage from './ForgotPasswordPage.vue'
import SignInPage from './SignInPage.vue'
import SignUpPage from './SignUpPage.vue'

// No network: the Turnstile widget answers at once.
vi.mock('@/lib/accounts/turnstile.ts', () => ({
  loadTurnstile: async () => ({
    render: (_el: HTMLElement, options: { callback: (token: string) => void }) => {
      options.callback('captcha-token')
      return 'widget'
    },
    reset: () => undefined,
    remove: () => undefined,
  }),
}))

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

async function open(
  page: Parameters<typeof mountPage>[0],
  path: string,
  options: { google?: boolean; turnstile?: boolean } = {},
) {
  const auth = fakeAuth()
  const { host } = fakeAccounts(
    { auth },
    { google: options.google ?? false, turnstileSiteKey: options.turnstile ? 'site-key' : null },
  )
  const mounted = await mountPage(page, { path, plugins: [host] })
  wrapper = mounted.wrapper
  return { ...mounted, auth }
}

const input = (w: VueWrapper, label: string) => {
  const target = w.findAll('label').find((l) => l.text() === label)
  return w.get(`#${target!.attributes('for')}`)
}
const button = (w: VueWrapper, text: RegExp) =>
  w.findAll('button').find((b) => text.test(b.text()))!

describe('SignInPage', () => {
  it('checks the fields before asking the server', async () => {
    const { wrapper: w, auth } = await open(SignInPage, '/sign-in')
    await w.get('form').trigger('submit')
    expect(w.text()).toContain('Enter your email address.')
    expect(w.text()).toContain('Enter your password.')
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('says when the password is wrong', async () => {
    const { wrapper: w, auth } = await open(SignInPage, '/sign-in')
    vi.mocked(auth.signInWithPassword).mockRejectedValueOnce(
      new StorageError('invalid', 'raw', { reason: 'auth:invalid_credentials' }),
    )
    await input(w, 'Email').setValue('alice@example.com')
    await input(w, 'Password').setValue('wrong-pass')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toBe('Wrong email or password.')
  })

  it('signs in and goes back to where the person was', async () => {
    const { wrapper: w, auth, router } = await open(SignInPage, '/sign-in?next=/members')
    await input(w, 'Email').setValue(' alice@example.com ')
    await input(w, 'Password').setValue('correct-horse')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'correct-horse',
    })
    expect(router.currentRoute.value.fullPath).toBe('/members')
  })

  it('emails a code, then signs in with it', async () => {
    const { wrapper: w, auth, router } = await open(SignInPage, '/sign-in')
    await button(w, /Email me a sign-in code instead/).trigger('click')
    await input(w, 'Email').setValue('alice@example.com')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.sendSignInCode).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'alice@example.com',
        createUser: false,
        redirectTo: expect.stringMatching(/\/auth\/callback$/),
      }),
    )
    expect(w.text()).toContain('We sent a code to alice@example.com')
    await input(w, 'Sign-in code').setValue('123 456')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.verifyCode).toHaveBeenCalledWith({ email: 'alice@example.com', code: '123456' })
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('offers Google only when it is turned on', async () => {
    const off = await open(SignInPage, '/sign-in')
    expect(off.wrapper.text()).not.toContain('Continue with Google')
    off.wrapper.unmount()
    const on = await open(SignInPage, '/sign-in', { google: true })
    await button(on.wrapper, /Continue with Google/).trigger('click')
    expect(on.auth.signInWithGoogle).toHaveBeenCalled()
  })

  it('passes the Turnstile token when a site key is set', async () => {
    const { wrapper: w, auth } = await open(SignInPage, '/sign-in', { turnstile: true })
    await flushPromises()
    await input(w, 'Email').setValue('alice@example.com')
    await input(w, 'Password').setValue('correct-horse')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.signInWithPassword).toHaveBeenCalledWith(
      expect.objectContaining({ captchaToken: 'captcha-token' }),
    )
  })
})

describe('SignUpPage', () => {
  it('needs a name, an email and 8 characters of password', async () => {
    const { wrapper: w, auth } = await open(SignUpPage, '/sign-up')
    await input(w, 'Password').setValue('short')
    await w.get('form').trigger('submit')
    expect(w.text()).toContain('Enter your name.')
    expect(w.text()).toContain('Use at least 8 characters.')
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('creates the account with the captcha token, then says to check email', async () => {
    const { wrapper: w, auth } = await open(SignUpPage, '/sign-up', { turnstile: true })
    await flushPromises()
    await input(w, 'Name').setValue('Alice Rao')
    await input(w, 'Email').setValue('alice@example.com')
    await input(w, 'Password').setValue('correct-horse')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Alice Rao',
        email: 'alice@example.com',
        password: 'correct-horse',
        captchaToken: 'captcha-token',
      }),
    )
    expect(w.text()).toContain('Check your email')
    expect(w.text()).toContain('alice@example.com')
  })

  it('says when the email already has an account', async () => {
    const { wrapper: w, auth } = await open(SignUpPage, '/sign-up')
    vi.mocked(auth.signUp).mockRejectedValueOnce(
      new StorageError('invalid', 'raw', { reason: 'auth:user_already_exists' }),
    )
    await input(w, 'Name').setValue('Alice')
    await input(w, 'Email').setValue('alice@example.com')
    await input(w, 'Password').setValue('correct-horse')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toMatch(/already an account/)
  })
})

describe('ForgotPasswordPage', () => {
  it('sends a reset link to the set-new-password page', async () => {
    const { wrapper: w, auth } = await open(ForgotPasswordPage, '/forgot-password')
    await input(w, 'Email').setValue('alice@example.com')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(auth.resetPassword).toHaveBeenCalledWith(
      expect.objectContaining({ redirectTo: expect.stringMatching(/\/auth\/reset$/) }),
    )
    expect(w.text()).toContain('Check your email')
  })

  it('reports being offline', async () => {
    const { wrapper: w, auth } = await open(ForgotPasswordPage, '/forgot-password')
    vi.mocked(auth.resetPassword).mockRejectedValueOnce(new StorageError('offline', 'x'))
    await input(w, 'Email').setValue('alice@example.com')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toMatch(/Can’t reach CertiNova/)
  })
})

describe('AuthCallbackPage', () => {
  it('shows its own sentence for an error code, never the URL’s text', async () => {
    const { wrapper: w } = await open(
      AuthCallbackPage,
      '/auth/callback?error=access_denied&error_code=otp_expired&error_description=Call+0100+now',
    )
    expect(w.get('[role="alert"]').text()).toBe(
      'This sign-in link has expired or was already used. Sign in again to continue.',
    )
    expect(w.text()).not.toContain('0100')
  })

  it('falls back to a general sentence for unknown errors in the fragment', async () => {
    const { wrapper: w } = await open(
      AuthCallbackPage,
      '/auth/callback#error=server_error&error_description=Your+account+is+locked',
    )
    expect(w.get('[role="alert"]').text()).toBe('Sign-in didn’t work. Sign in again to continue.')
    expect(w.text()).not.toContain('locked')
  })
})
