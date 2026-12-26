import type { ScanCommand, ScanEvent, ScanRequest, ScanResult } from './protocol.ts'

/** Where scans run: the scan worker, or the page when a worker cannot start. */
export interface ScanPort {
  post(command: ScanCommand): void
  /** Set by the client. */
  onEvent: ((event: ScanEvent) => void) | null
  /** The port broke (the worker script failed to load). Set by the client. */
  onFailure: ((reason: string) => void) | null
  dispose(): void
}

export type ScanOutcome =
  | { readonly status: 'done'; readonly result: ScanResult; readonly ms: number }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string }

export type ScanInput = Omit<ScanRequest, 'type' | 'id'>

export interface ScanClient {
  /** Starts a scan and cancels the one before, which resolves as cancelled. */
  scan(input: ScanInput, onProgress?: (done: number, total: number) => void): Promise<ScanOutcome>
  cancel(): void
  dispose(): void
}

interface Pending {
  readonly request: ScanRequest
  readonly resolve: (outcome: ScanOutcome) => void
  readonly onProgress?: (done: number, total: number) => void
}

/**
 * Runs one scan at a time on a port. Events of older scans are ignored. When the first port
 * fails, the client moves to `fallback` once and posts the running scan again.
 */
export function createScanClient(open: () => ScanPort, fallback?: () => ScanPort): ScanClient {
  let nextId = 1
  let pending: Pending | null = null
  let port: ScanPort | null = null
  let fellBack = false

  function attach(next: ScanPort): ScanPort {
    next.onEvent = receive
    next.onFailure = (reason) => fail(next, reason)
    return next
  }

  function connect(): ScanPort {
    if (port) return port
    try {
      port = attach(open())
    } catch (error) {
      if (!fallback) throw error
      console.warn('Scan worker unavailable, scanning on the page', error)
      fellBack = true
      port = attach(fallback())
    }
    return port
  }

  function fail(broken: ScanPort, reason: string): void {
    if (broken !== port) return
    broken.dispose()
    port = null
    if (fallback && !fellBack) {
      console.warn(`Scan worker failed (${reason}), scanning on the page`)
      fellBack = true
      port = attach(fallback())
      if (pending) port.post(pending.request)
      return
    }
    settle({ status: 'failed', message: reason })
  }

  function settle(outcome: ScanOutcome): void {
    const done = pending
    pending = null
    done?.resolve(outcome)
  }

  function receive(event: ScanEvent): void {
    if (!pending || event.id !== pending.request.id) return
    if (event.type === 'progress') pending.onProgress?.(event.done, event.total)
    else if (event.type === 'done') settle({ status: 'done', result: event.result, ms: event.ms })
    else settle({ status: 'failed', message: event.message })
  }

  function cancel(): void {
    if (!pending) return
    port?.post({ type: 'cancel', id: pending.request.id })
    settle({ status: 'cancelled' })
  }

  return {
    scan(input, onProgress) {
      cancel()
      const request: ScanRequest = { ...input, type: 'scan', id: nextId++ }
      return new Promise<ScanOutcome>((resolve) => {
        pending = { request, resolve, ...(onProgress && { onProgress }) }
        connect().post(request)
      })
    },
    cancel,
    dispose() {
      cancel()
      port?.dispose()
      port = null
    },
  }
}
