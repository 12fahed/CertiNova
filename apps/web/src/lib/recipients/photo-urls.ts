/**
 * Object URLs for photo thumbnails, shared by grid cells. A URL is revoked once no cell holds it
 * and it has fallen out of the small idle cache, so scrolling back does not refetch.
 */
export interface PhotoUrls {
  acquire(key: string): Promise<string | null>
  release(key: string): void
  /** Revokes every URL. */
  clear(): void
}

export interface PhotoUrlOptions {
  load(key: string): Promise<Blob | null>
  keepIdle?: number
  createUrl?: (blob: Blob) => string
  revokeUrl?: (url: string) => void
}

interface Entry {
  url: Promise<string | null>
  holders: number
}

export function createPhotoUrls(options: PhotoUrlOptions): PhotoUrls {
  const keepIdle = options.keepIdle ?? 60
  const createUrl = options.createUrl ?? ((blob) => URL.createObjectURL(blob))
  const revokeUrl = options.revokeUrl ?? ((url) => URL.revokeObjectURL(url))
  const entries = new Map<string, Entry>()
  // Keys nobody holds, oldest first.
  const idle = new Set<string>()

  function drop(key: string): void {
    const entry = entries.get(key)
    entries.delete(key)
    idle.delete(key)
    void entry?.url.then((url) => url && revokeUrl(url))
  }

  return {
    acquire(key) {
      let entry = entries.get(key)
      if (!entry) {
        entry = {
          holders: 0,
          url: options.load(key).then(
            (blob) => (blob ? createUrl(blob) : null),
            () => null,
          ),
        }
        entries.set(key, entry)
      }
      entry.holders++
      idle.delete(key)
      return entry.url
    },
    release(key) {
      const entry = entries.get(key)
      if (!entry || --entry.holders > 0) return
      idle.add(key)
      while (idle.size > keepIdle) drop(idle.values().next().value!)
    },
    clear() {
      for (const key of [...entries.keys()]) drop(key)
    },
  }
}
