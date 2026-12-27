/** Only paths inside the app: no other origins, no protocol-relative URLs. */
export function safeNext(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  if (value.startsWith('/sign-') || value.startsWith('/auth/')) return fallback
  return value
}

/** Where email links and Google send the person back: the callback finishes sign-in. */
export function callbackUrl(origin: string, next: string): string {
  const url = new URL('/auth/callback', origin)
  if (next !== '/') url.searchParams.set('next', next)
  return url.toString()
}

export function resetUrl(origin: string): string {
  return new URL('/auth/reset', origin).toString()
}
