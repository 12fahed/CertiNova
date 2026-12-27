const PENDING_KEY = 'certinova.pendingInvite'

/** The token rides in the fragment, so it never reaches a server or a log. */
export function inviteLink(origin: string, token: string): string {
  return `${origin}/invite#${token}`
}

export function tokenFromHash(hash: string): string | null {
  const token = hash.replace(/^#/, '').trim()
  return /^[\w-]{20,100}$/.test(token) ? token : null
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function store(): Store | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Kept on this device while the person signs in, so the token stays out of every URL. */
export const pendingInvite = {
  get: (): string | null => store()?.getItem(PENDING_KEY) ?? null,
  set: (token: string): void => store()?.setItem(PENDING_KEY, token),
  clear: (): void => store()?.removeItem(PENDING_KEY),
}
