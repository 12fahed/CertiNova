import { computed, shallowRef, type ComputedRef } from 'vue'

/** Selected element IDs, in the order they were picked. Not part of undo history. */
export interface Selection {
  readonly ids: ComputedRef<readonly string[]>
  /** The element the properties panel shows: the last one picked. */
  readonly primary: ComputedRef<string | null>
  has(id: string): boolean
  /** `additive` toggles `id` in a multi-selection (Shift-click, for stage B). */
  select(id: string, options?: { additive?: boolean }): void
  set(ids: readonly string[]): void
  clear(): void
  /** Drops IDs that are no longer in the document. */
  keepOnly(existing: Iterable<string>): void
}

export function createSelection(): Selection {
  const ids = shallowRef<readonly string[]>([])

  function set(next: readonly string[]): void {
    const same = next.length === ids.value.length && next.every((id, i) => ids.value[i] === id)
    if (!same) ids.value = [...new Set(next)]
  }

  return {
    ids: computed(() => ids.value),
    primary: computed(() => ids.value.at(-1) ?? null),
    has: (id) => ids.value.includes(id),
    select(id, options = {}) {
      if (!options.additive) return set([id])
      set(ids.value.includes(id) ? ids.value.filter((x) => x !== id) : [...ids.value, id])
    },
    set,
    clear: () => set([]),
    keepOnly(existing) {
      const keep = new Set(existing)
      set(ids.value.filter((id) => keep.has(id)))
    },
  }
}
