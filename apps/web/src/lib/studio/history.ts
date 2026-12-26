export const HISTORY_LIMIT = 100
/** Edits with the same coalesce key closer together than this merge into one step. */
export const COALESCE_MS = 1000

export interface EditOptions {
  /** Shown as "Undo <label>". */
  readonly label: string
  /**
   * Consecutive edits with the same key are one undo step, e.g. `move:<id>` while dragging or
   * `text:<id>` while typing. `seal()` ends the run, e.g. on pointer up or blur.
   */
  readonly coalesceKey?: string
  /** A pointer gesture: merges with the same key until `seal()`, however long the pauses. */
  readonly gesture?: boolean
}

interface Entry<T> {
  readonly state: T
  /** The edit that produced this state. */
  readonly label: string
  readonly key: string | undefined
  readonly at: number
}

export interface History<T> {
  readonly present: T
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** Label of the edit undo would revert. */
  readonly undoLabel: string | null
  readonly redoLabel: string | null
  /** Number of undo steps available. */
  readonly depth: number
  push(state: T, options: EditOptions): void
  undo(): T | undefined
  redo(): T | undefined
  /** Ends coalescing: the next edit starts a new step. */
  seal(): void
  /** Forgets every step, e.g. after loading another document. */
  reset(state: T): void
}

export interface HistoryOptions {
  readonly limit?: number
  readonly coalesceMs?: number
  readonly now?: () => number
}

/** Undo and redo over immutable states, with coalescing for continuous edits. */
export function createHistory<T>(initial: T, options: HistoryOptions = {}): History<T> {
  const limit = options.limit ?? HISTORY_LIMIT
  const coalesceMs = options.coalesceMs ?? COALESCE_MS
  const now = options.now ?? Date.now

  let past: Entry<T>[] = []
  let future: Entry<T>[] = []
  let present: Entry<T> = { state: initial, label: '', key: undefined, at: 0 }
  let sealed = true

  return {
    get present() {
      return present.state
    },
    get canUndo() {
      return past.length > 0
    },
    get canRedo() {
      return future.length > 0
    },
    get undoLabel() {
      return past.length > 0 ? present.label : null
    },
    get redoLabel() {
      return future[0]?.label ?? null
    },
    get depth() {
      return past.length
    },

    push(state, { label, coalesceKey, gesture = false }) {
      const at = now()
      const merge =
        !sealed &&
        coalesceKey !== undefined &&
        coalesceKey === present.key &&
        (gesture || at - present.at <= coalesceMs) &&
        past.length > 0
      if (merge) {
        present = { state, label: present.label, key: coalesceKey, at }
      } else {
        past.push(present)
        if (past.length > limit) past = past.slice(past.length - limit)
        present = { state, label, key: coalesceKey, at }
      }
      future = []
      sealed = coalesceKey === undefined
    },

    undo() {
      const previous = past.pop()
      if (!previous) return undefined
      future.unshift(present)
      present = previous
      sealed = true
      return present.state
    },

    redo() {
      const next = future.shift()
      if (!next) return undefined
      past.push(present)
      present = next
      sealed = true
      return present.state
    },

    seal() {
      sealed = true
    },

    reset(state) {
      past = []
      future = []
      present = { state, label: '', key: undefined, at: 0 }
      sealed = true
    },
  }
}
