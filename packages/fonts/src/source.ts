import { matchFont } from './match.ts'
import type { FontFileReader, FontSource } from './types.ts'

/** A FontSource that reads each file once, on first request, and keeps the bytes. */
export function createFontSource(read: FontFileReader): FontSource {
  const files = new Map<string, Promise<Uint8Array>>()
  return {
    async load(request) {
      const match = matchFont(request)
      if (!match) return undefined
      let pending = files.get(match.file.path)
      if (!pending) {
        pending = read(match.file)
        files.set(match.file.path, pending)
        pending.catch(() => files.delete(match.file.path))
      }
      return { ...match, key: `bundled:${match.file.path}`, data: await pending }
    },
  }
}
