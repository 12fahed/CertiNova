import {
  USAGE_EVENTS_PATH,
  type UsageEvent,
  type UsageEventResult,
} from '@certinova/directory-client'

export type SendOutcome =
  /** One result per event, in order. */
  | { readonly kind: 'sent'; readonly results: readonly UsageEventResult[] }
  /** The Worker refused the request as malformed: sending it again cannot help. */
  | { readonly kind: 'invalid' }
  /** Offline, rate-limited or a server error. Keep the events. */
  | { readonly kind: 'retry'; readonly retryAfterMs: number | null }

export interface UsageTransport {
  send(events: readonly UsageEvent[], options: { keepalive: boolean }): Promise<SendOutcome>
}

const STATUSES = new Set(['accepted', 'duplicate', 'rejected'])

/** Retry-After in seconds or as an HTTP date, in ms from `now`. */
export function retryAfterMs(header: string | null, now: number): number | null {
  if (!header) return null
  const value = header.trim()
  if (/^\d+$/.test(value)) return Number(value) * 1000
  const date = Date.parse(value)
  return Number.isNaN(date) ? null : Math.max(0, date - now)
}

function parseResults(body: unknown, expected: number): UsageEventResult[] | null {
  const results = (body as { results?: unknown } | null)?.results
  if (!Array.isArray(results) || results.length !== expected) return null
  const parsed: UsageEventResult[] = []
  for (const item of results) {
    const status = (item as { status?: unknown } | null)?.status
    if (typeof status !== 'string' || !STATUSES.has(status)) return null
    parsed.push({ status: status as UsageEventResult['status'] })
  }
  return parsed
}

/** Posts batches to the directory Worker. Sends no cookies and no referrer. */
export function fetchTransport(
  baseUrl: string,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  now: () => number = Date.now,
): UsageTransport {
  const url = `${baseUrl.replace(/\/+$/, '')}${USAGE_EVENTS_PATH}`
  return {
    async send(events, { keepalive }) {
      let response: Response
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ events }),
          keepalive,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        })
      } catch {
        return { kind: 'retry', retryAfterMs: null }
      }
      if (response.ok) {
        const results = parseResults(await response.json().catch(() => null), events.length)
        return results ? { kind: 'sent', results } : { kind: 'retry', retryAfterMs: null }
      }
      if (response.status === 400 || response.status === 413) return { kind: 'invalid' }
      return {
        kind: 'retry',
        retryAfterMs:
          response.status === 429 ? retryAfterMs(response.headers.get('retry-after'), now()) : null,
      }
    },
  }
}
