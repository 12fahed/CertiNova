import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface OgCard {
  /** Short label above the title, such as "Docs". */
  eyebrow: string
  title: string
  description: string
  /** Host shown at the bottom, such as "certinova.example". */
  host: string
}

/**
 * A content hash for one card. `fingerprint` covers the renderer code and its fonts, so a design
 * change re-renders every card while unchanged pages keep their cached PNG.
 */
export function ogCacheKey(card: OgCard, fingerprint: string): string {
  const fields = [fingerprint, card.eyebrow, card.title, card.description, card.host]
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 16)
}

/** Hashes files and strings into one fingerprint. */
export function fingerprintOf(parts: readonly (string | Uint8Array)[]): string {
  const hash = createHash('sha256')
  for (const part of parts) {
    hash.update(createHash('sha256').update(part).digest())
  }
  return hash.digest('hex').slice(0, 16)
}

export type CacheResult = 'cached' | 'rendered'

/**
 * Copies the cached PNG for `key` to `outFile`, rendering it first if the cache misses. The
 * cache write goes through a temporary file so an interrupted build never leaves half a PNG.
 */
export async function ensureOgImage(options: {
  key: string
  cacheDir: string
  outFile: string
  render: () => Promise<Uint8Array> | Uint8Array
}): Promise<CacheResult> {
  const cached = join(options.cacheDir, `${options.key}.png`)
  let result: CacheResult = 'cached'
  if (!existsSync(cached)) {
    mkdirSync(options.cacheDir, { recursive: true })
    const temp = `${cached}.${process.pid}.tmp`
    writeFileSync(temp, await options.render())
    renameSync(temp, cached)
    result = 'rendered'
  }
  mkdirSync(dirname(options.outFile), { recursive: true })
  copyFileSync(cached, options.outFile)
  return result
}
