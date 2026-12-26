export const AUTOSAVE_DELAY_MS = 800

/** `pending`: changed, waiting for the debounce. `error`: the last write failed. */
export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error'

export interface Timers {
  setTimeout(run: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

export interface AutosaveOptions<T> {
  save(value: T): Promise<void>
  delay?: number
  timers?: Timers
  onChange?(status: SaveStatus, error: unknown): void
}

export interface Autosave<T> {
  readonly status: SaveStatus
  readonly error: unknown
  /** The value to keep. Saved after the delay unless it is the one already saved. */
  change(value: T): void
  /** Marks `value` as stored without writing it, e.g. after loading or a restore. */
  markSaved(value: T): void
  /** Writes now if needed. Resolves true when the stored value is the current one. */
  flush(): Promise<boolean>
  dispose(): void
}

const defaultTimers: Timers = {
  setTimeout: (run, ms) => globalThis.setTimeout(run, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/** Debounced saving of the latest value. Values are compared by identity. */
export function createAutosave<T>(initial: T, options: AutosaveOptions<T>): Autosave<T> {
  const delay = options.delay ?? AUTOSAVE_DELAY_MS
  const timers = options.timers ?? defaultTimers
  let desired = initial
  let saved = initial
  let status: SaveStatus = 'saved'
  let error: unknown = null
  let timer: unknown = null
  let inflight: Promise<void> | null = null
  let disposed = false
  // Bumped by markSaved, so a write that was already running cannot override it.
  let baseline = 0

  function set(next: SaveStatus, failure: unknown = null): void {
    if (status === next && error === failure) return
    status = next
    error = failure
    options.onChange?.(status, error)
  }

  function cancelTimer(): void {
    if (timer === null) return
    timers.clearTimeout(timer)
    timer = null
  }

  function schedule(): void {
    cancelTimer()
    if (disposed) return
    timer = timers.setTimeout(() => {
      timer = null
      void write()
    }, delay)
  }

  async function write(): Promise<void> {
    if (inflight) return inflight
    if (desired === saved) {
      set('saved')
      return
    }
    const target = desired
    const started = baseline
    set('saving')
    inflight = (async () => {
      try {
        await options.save(target)
        if (started === baseline) saved = target
        if (desired === saved) set('saved')
        else {
          set('pending')
          schedule()
        }
      } catch (failure) {
        set('error', failure)
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  return {
    get status() {
      return status
    },
    get error() {
      return error
    },
    change(value) {
      desired = value
      if (inflight) return
      if (desired === saved) {
        cancelTimer()
        set('saved')
        return
      }
      if (status !== 'error') set('pending')
      schedule()
    },
    markSaved(value) {
      cancelTimer()
      baseline++
      desired = value
      saved = value
      if (!inflight) set('saved')
    },
    async flush() {
      cancelTimer()
      if (inflight) await inflight
      if (desired !== saved) await write()
      return desired === saved
    },
    dispose() {
      disposed = true
      cancelTimer()
    },
  }
}
