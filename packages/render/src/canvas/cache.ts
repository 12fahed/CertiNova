/**
 * A bounded map that approximates LRU with two generations. Reads hit `young` first; a hit in
 * `old` moves the entry to `young`. When `young` reaches the limit, `old` is dropped and `young`
 * becomes `old`, so between `limit` and `2 × limit` entries stay cached.
 */
export class GenerationalCache<K, V> {
  #young = new Map<K, V>()
  #old = new Map<K, V>()
  readonly #limit: number
  readonly #onEvict: ((value: V, key: K) => void) | undefined

  constructor(limit: number, onEvict?: (value: V, key: K) => void) {
    if (!(limit >= 1)) throw new RangeError('cache limit must be at least 1')
    this.#limit = limit
    this.#onEvict = onEvict
  }

  get size(): number {
    return this.#young.size + this.#old.size
  }

  get(key: K): V | undefined {
    const young = this.#young.get(key)
    if (young !== undefined) return young
    const old = this.#old.get(key)
    if (old !== undefined) {
      this.#old.delete(key)
      this.set(key, old)
    }
    return old
  }

  set(key: K, value: V): void {
    this.#old.delete(key)
    this.#young.set(key, value)
    if (this.#young.size < this.#limit) return
    const dropped = this.#old
    this.#old = this.#young
    this.#young = new Map()
    if (this.#onEvict) dropped.forEach(this.#onEvict)
  }

  delete(key: K): void {
    this.#young.delete(key)
    this.#old.delete(key)
  }

  values(): V[] {
    return [...this.#young.values(), ...this.#old.values()]
  }

  clear(): void {
    const all = [...this.#young, ...this.#old]
    this.#young = new Map()
    this.#old = new Map()
    if (this.#onEvict) for (const [key, value] of all) this.#onEvict(value, key)
  }
}

/** Drops a pending entry that fails or yields undefined, so the next request tries again. */
export function forgetOnFailure<T>(
  cache: GenerationalCache<string, Promise<T | undefined>>,
  key: string,
  pending: Promise<T | undefined>,
): void {
  pending.then(
    (value) => {
      if (value === undefined && cache.get(key) === pending) cache.delete(key)
    },
    () => {
      if (cache.get(key) === pending) cache.delete(key)
    },
  )
}
