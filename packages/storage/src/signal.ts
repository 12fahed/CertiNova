/** A value that changes over time. Framework-free: the app wraps it in its own reactive state. */
export interface Signal<T> {
  readonly value: T
  /** Calls `listener` on every change (not with the current value). Returns an unsubscribe. */
  subscribe(listener: (value: T) => void): () => void
}

export interface WritableSignal<T> extends Signal<T> {
  set(value: T): void
}

export function createSignal<T>(initial: T): WritableSignal<T> {
  let current = initial
  const listeners = new Set<(value: T) => void>()
  return {
    get value() {
      return current
    },
    set(value) {
      if (Object.is(value, current)) return
      current = value
      for (const listener of [...listeners]) listener(value)
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
