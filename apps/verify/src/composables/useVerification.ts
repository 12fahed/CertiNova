import { onScopeDispose, shallowRef, type ShallowRef } from 'vue'
import type { CheckResult } from '@/lib/check.ts'
import { pageUrlFor, readRecordFragment } from '@/lib/fragment.ts'

export type VerifyState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'checking'; readonly fragment: string; readonly url: string }
  | {
      readonly phase: 'done'
      readonly fragment: string
      readonly url: string
      readonly result: CheckResult
    }

// checkCertificate never throws; this only covers a bug, without claiming anything.
const failedCheck: CheckResult = {
  verdict: { status: 'unavailable', reason: 'directory' },
  record: null,
  keyId: null,
  key: null,
}

export interface Verification {
  readonly state: ShallowRef<VerifyState>
  /** Puts the fragment in the address bar (no reload, no history entry) and checks it. */
  open(fragment: string): void
  retry(): void
}

export interface VerificationOptions {
  readonly check: (fragment: string) => Promise<CheckResult>
  readonly window?: Pick<
    Window,
    'location' | 'history' | 'addEventListener' | 'removeEventListener'
  >
}

/** Follows the URL fragment: every change of `#…` runs one check; older answers are dropped. */
export function useVerification(options: VerificationOptions): Verification {
  const win = options.window ?? window
  const state = shallowRef<VerifyState>({ phase: 'idle' })
  let seq = 0

  async function run(fragment: string | null): Promise<void> {
    const mine = ++seq
    if (!fragment) {
      state.value = { phase: 'idle' }
      return
    }
    const url = pageUrlFor(fragment, win.location)
    state.value = { phase: 'checking', fragment, url }
    const result = await options.check(fragment).catch(() => failedCheck)
    if (mine === seq) state.value = { phase: 'done', fragment, url, result }
  }

  const onHashChange = () => void run(readRecordFragment(win.location.hash))
  win.addEventListener('hashchange', onHashChange)
  onScopeDispose(() => win.removeEventListener('hashchange', onHashChange))
  onHashChange()

  return {
    state,
    open(fragment) {
      const { pathname, search } = win.location
      win.history.replaceState(win.history.state, '', `${pathname}${search}#${fragment}`)
      void run(fragment)
    },
    retry() {
      const current = state.value
      if (current.phase !== 'idle') void run(current.fragment)
    },
  }
}
