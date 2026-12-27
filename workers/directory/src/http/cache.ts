/** Edge cache for public responses. Keys are absolute URLs. */
export interface ResponseCache {
  match(url: string): Promise<Response | undefined>
  put(url: string, response: Response): Promise<void>
  delete(url: string): Promise<void>
}

/** The Workers Cache API. It is per data centre, so purges only reach the local one. */
export class EdgeCache implements ResponseCache {
  constructor(private readonly cache: Cache) {}

  match(url: string): Promise<Response | undefined> {
    return this.cache.match(url)
  }

  async put(url: string, response: Response): Promise<void> {
    await this.cache.put(url, response)
  }

  async delete(url: string): Promise<void> {
    await this.cache.delete(url)
  }
}

export const noCache: ResponseCache = {
  match: async () => undefined,
  put: async () => {},
  delete: async () => {},
}

export const CachePolicy = {
  /** Key lookups: changes (retire, compromise) show up within about a minute. */
  key: 'public, max-age=60, stale-while-revalidate=600',
  /** Revocation lists: short, so a revocation reaches verifiers quickly. */
  revocations: 'public, max-age=60, stale-while-revalidate=60',
  directoryKey: 'public, max-age=3600, stale-while-revalidate=86400',
  /** Content-addressed bytes never change. */
  design: 'public, max-age=31536000, immutable',
  notFound: 'public, max-age=30',
  none: 'no-store',
} as const
