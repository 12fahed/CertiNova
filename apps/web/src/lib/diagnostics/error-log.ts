import type { App } from 'vue'
import { scrubText } from './scrub.ts'

export interface LoggedError {
  /** Epoch ms. */
  readonly time: number
  /** A machine code such as `not-found` or `TypeError`, when the error has one. */
  readonly code: string | null
  /** Scrubbed: see scrub.ts. */
  readonly message: string
}

export interface ErrorLog {
  record(error: unknown): void
  entries(): readonly LoggedError[]
  clear(): void
}

const CODE = /^[\w:.-]{1,60}$/

function codeOf(error: unknown): string | null {
  const e = (typeof error === 'object' && error !== null ? error : {}) as {
    code?: unknown
    reason?: unknown
    name?: unknown
  }
  for (const value of [e.reason, e.code]) {
    if (typeof value === 'string' && CODE.test(value)) return value
  }
  if (typeof e.name === 'string' && e.name !== 'Error' && CODE.test(e.name)) return e.name
  return null
}

function messageOf(error: unknown): string {
  if (error instanceof Error || (typeof error === 'object' && error !== null)) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  return typeof error === 'string' ? error : 'Unknown error'
}

/** The last `size` errors, in memory only. Messages are scrubbed as they come in. */
export function createErrorLog(size = 20, now: () => number = Date.now): ErrorLog {
  let items: LoggedError[] = []
  return {
    record(error) {
      items.push({ time: now(), code: codeOf(error), message: scrubText(messageOf(error)) })
      if (items.length > size) items = items.slice(-size)
    },
    entries: () => [...items],
    clear() {
      items = []
    },
  }
}

/** The app's errors, for "Copy diagnostic report". */
export const appErrors = createErrorLog()

/** Records uncaught errors: Vue's, and the window's. They are still logged to the console. */
export function followAppErrors(
  app: Pick<App, 'config'>,
  log: ErrorLog = appErrors,
  target: Pick<Window, 'addEventListener'> = window,
): void {
  app.config.errorHandler = (error) => {
    log.record(error)
    console.error(error)
  }
  target.addEventListener('error', (event) => log.record(event.error ?? event.message))
  target.addEventListener('unhandledrejection', (event) => log.record(event.reason))
}
