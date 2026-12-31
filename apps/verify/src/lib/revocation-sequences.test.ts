import { describe, expect, it } from 'vitest'
import {
  MAX_REMEMBERED_KEYS,
  SEQUENCES_STORAGE_KEY,
  createSequenceStore,
} from './revocation-sequences.ts'

/** A Storage stand-in. `full` makes every write throw, like a full quota. */
function fakeStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  let full = false
  return {
    items,
    fill: () => (full = true),
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('quota', 'QuotaExceededError')
      items.set(key, value)
    },
  }
}

describe('createSequenceStore', () => {
  it('remembers the highest sequence per key and never lowers it', () => {
    const store = createSequenceStore(fakeStorage())
    expect(store.highest('aa')).toBeNull()
    store.remember('aa', 4)
    store.remember('aa', 2)
    store.remember('bb', 0)
    expect(store.highest('aa')).toBe(4)
    expect(store.highest('bb')).toBe(0)
  })

  it('keeps the marks in storage, shared by every page that reads it', () => {
    const storage = fakeStorage()
    createSequenceStore(storage).remember('aa', 7)
    expect(JSON.parse(storage.items.get(SEQUENCES_STORAGE_KEY)!)).toEqual([['aa', 7]])
    expect(createSequenceStore(storage).highest('aa')).toBe(7)
  })

  it(`keeps at most ${MAX_REMEMBERED_KEYS} keys, dropping the least recently checked`, () => {
    const storage = fakeStorage()
    const store = createSequenceStore(storage)
    for (let i = 0; i <= MAX_REMEMBERED_KEYS; i++) store.remember(`key${i}`, i)
    store.remember('key1', 1)
    expect(store.highest('key0')).toBeNull()
    expect(store.highest('key1')).toBe(1)
    expect(store.highest(`key${MAX_REMEMBERED_KEYS}`)).toBe(MAX_REMEMBERED_KEYS)
    expect(JSON.parse(storage.items.get(SEQUENCES_STORAGE_KEY)!)).toHaveLength(MAX_REMEMBERED_KEYS)
  })

  it('treats unreadable storage as empty and ignores bad entries', () => {
    expect(createSequenceStore(fakeStorage({ [SEQUENCES_STORAGE_KEY]: '{' })).highest('aa')).toBe(
      null,
    )
    const mixed = JSON.stringify([['aa', 3], ['bb', -1], ['cc', 'x'], 'dd', ['ee', 1.5]])
    const store = createSequenceStore(fakeStorage({ [SEQUENCES_STORAGE_KEY]: mixed }))
    expect(['aa', 'bb', 'cc', 'ee'].map((id) => store.highest(id))).toEqual([3, null, null, null])
  })

  it('works in memory without storage, or when storage is full', () => {
    const memory = createSequenceStore(null)
    memory.remember('aa', 2)
    expect(memory.highest('aa')).toBe(2)
    const storage = fakeStorage()
    storage.fill()
    expect(() => createSequenceStore(storage).remember('aa', 1)).not.toThrow()
  })
})
