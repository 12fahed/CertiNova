import type { AppContext } from '../env.ts'
import { defer } from '../env.ts'
import { toHex, sha256 } from '../encoding.ts'

/** Absolute URL of a public route on this Worker, used as the cache key. */
export function publicUrl(c: AppContext, path: string): string {
  return new URL(path, c.req.url).toString()
}

/**
 * Serves a public GET through the edge cache. Successful responses are stored; If-None-Match
 * is answered with 304 whether the response came from the cache or not.
 */
export async function cachedGet(
  c: AppContext,
  produce: () => Promise<Response>,
): Promise<Response> {
  const { cache } = c.get('deps')
  const key = publicUrl(c, new URL(c.req.url).pathname)
  const hit = await cache.match(key)
  let response: Response
  if (hit) {
    response = new Response(hit.body, hit)
  } else {
    response = await produce()
    if (response.status === 200) defer(c, cache.put(key, response.clone()))
  }
  return notModified(c, response) ?? response
}

function notModified(c: AppContext, response: Response): Response | null {
  const etag = response.headers.get('etag')
  const ifNoneMatch = c.req.header('if-none-match')
  if (!etag || !ifNoneMatch || response.status !== 200) return null
  const tags = ifNoneMatch.split(',').map((tag) => tag.trim().replace(/^W\//, ''))
  if (!tags.includes(etag) && !tags.includes('*')) return null
  const headers = new Headers({ etag })
  const cacheControl = response.headers.get('cache-control')
  if (cacheControl) headers.set('cache-control', cacheControl)
  return new Response(null, { status: 304, headers })
}

/** Purges public URLs from the local data centre's cache after a change. */
export function purge(c: AppContext, paths: readonly string[]): void {
  const { cache } = c.get('deps')
  defer(c, Promise.all(paths.map((path) => cache.delete(publicUrl(c, path)))))
}

/** Strong ETag over the body bytes. */
export async function etagFor(body: string | Uint8Array): Promise<string> {
  return `"${toHex((await sha256(body)).subarray(0, 16))}"`
}
