/**
 * The highest revocation list sequence this browser accepted per key (threat model F7). A
 * replayed older list, validly signed, must not pass as "not revoked".
 */
export interface SequenceStore {
  highest(keyId: string): number | null
  remember(keyId: string, sequence: number): void
}

/** Keys kept, most recently checked last. Older ones are dropped. */
export const MAX_REMEMBERED_KEYS = 200

export const SEQUENCES_STORAGE_KEY = 'certinova:revocation-sequences'

type Entry = [keyId: string, sequence: number]

function isEntry(value: unknown): value is Entry {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'string' &&
    Number.isSafeInteger(value[1]) &&
    (value[1] as number) >= 0
  )
}

/**
 * Keeps the marks in `storage`, or in memory when there is none. Unreadable or full storage
 * never breaks a check: it only forgets.
 */
export function createSequenceStore(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
): SequenceStore {
  let memory: Entry[] = []

  function read(): Entry[] {
    if (!storage) return memory
    try {
      const parsed: unknown = JSON.parse(storage.getItem(SEQUENCES_STORAGE_KEY) ?? '[]')
      return Array.isArray(parsed) ? parsed.filter(isEntry) : []
    } catch {
      return []
    }
  }

  function write(entries: Entry[]): void {
    memory = entries
    if (!storage) return
    try {
      storage.setItem(SEQUENCES_STORAGE_KEY, JSON.stringify(entries))
    } catch {
      // Private mode or a full quota: the mark lasts for this page only.
    }
  }

  return {
    highest(keyId) {
      return read().find(([id]) => id === keyId)?.[1] ?? null
    },
    remember(keyId, sequence) {
      const entries = read()
      const previous = entries.find(([id]) => id === keyId)?.[1] ?? -1
      const rest = entries.filter(([id]) => id !== keyId)
      rest.push([keyId, Math.max(previous, sequence)])
      write(rest.slice(-MAX_REMEMBERED_KEYS))
    },
  }
}

/** `window.localStorage`, or null where reading it throws (blocked storage). */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
