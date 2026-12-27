import type { DirectoryClient } from '@certinova/directory-client'
import {
  base64UrlDecode,
  deriveKeyId,
  verifyRevocationList,
  type VerifiedRevocationList,
} from '@certinova/record'
import { fromHex, toHex } from './hex.ts'

/** Reads a key's signed revocation list, checked against the pinned directory key. */
export interface RevocationReader {
  /** Null when the directory does not know the key: nothing is revoked. */
  list(keyId: string): Promise<VerifiedRevocationList | null>
  /** Drops the cached list, e.g. after a revoke or undo. */
  invalidate(keyId: string): void
}

export interface RevocationReaderOptions {
  /** How long a fetched list is reused. */
  readonly ttlMs?: number
  readonly now?: () => number
}

export class RevocationListError extends Error {
  override readonly name = 'RevocationListError'
}

export function createRevocationReader(
  client: Pick<DirectoryClient, 'directoryKey' | 'revocationList'>,
  options: RevocationReaderOptions = {},
): RevocationReader {
  const ttl = options.ttlMs ?? 60_000
  const now = options.now ?? Date.now
  let pinned: Promise<Uint8Array> | null = null
  const cache = new Map<string, { at: number; list: Promise<VerifiedRevocationList | null> }>()

  // The directory key is fetched once per page and then pinned.
  function directoryKey(): Promise<Uint8Array> {
    pinned ??= client.directoryKey().then((info) => {
      const key = base64UrlDecode(info.publicKey)
      if (toHex(deriveKeyId(key)) !== info.keyId) {
        throw new RevocationListError('the directory key does not match its ID')
      }
      return key
    })
    pinned.catch(() => (pinned = null))
    return pinned
  }

  async function fetchList(keyId: string): Promise<VerifiedRevocationList | null> {
    const [key, envelope] = await Promise.all([directoryKey(), client.revocationList(keyId)])
    if (!envelope) return null
    const verified = verifyRevocationList(envelope, key, { keyId: fromHex(keyId) })
    if (!verified.ok) throw new RevocationListError(verified.message)
    return verified.value
  }

  return {
    list(keyId) {
      const hit = cache.get(keyId)
      if (hit && now() - hit.at < ttl) return hit.list
      const list = fetchList(keyId)
      cache.set(keyId, { at: now(), list })
      list.catch(() => cache.delete(keyId))
      return list
    },
    invalidate(keyId) {
      cache.delete(keyId)
    },
  }
}

/** How many of these certificate IDs the list holds. */
export function countRevoked(
  list: VerifiedRevocationList | null,
  ids: readonly Uint8Array[],
): number {
  if (!list) return 0
  return ids.reduce((count, id) => count + (list.has(id) ? 1 : 0), 0)
}
