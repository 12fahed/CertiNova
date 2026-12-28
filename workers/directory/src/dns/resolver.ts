/** Looks up TXT records. Throws DnsError when the answer cannot be trusted either way. */
export interface DnsResolver {
  txt(name: string): Promise<string[]>
}

export class DnsError extends Error {
  override readonly name = 'DnsError'
  /**
   * True when the resolver could not be reached or answered with an HTTP error: says nothing
   * about the name. False when the resolver answered with a DNS error (SERVFAIL, REFUSED).
   */
  readonly outage: boolean

  constructor(message: string, options: { cause?: unknown; outage?: boolean } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.outage = options.outage ?? true
  }
}

const TXT = 16
const NOERROR = 0
const NXDOMAIN = 3

interface DnsJson {
  Status?: number
  Answer?: { type?: number; data?: string }[]
}

/** DNS over HTTPS with the JSON API (`application/dns-json`). */
export class DohResolver implements DnsResolver {
  readonly #endpoint: string
  readonly #fetch: typeof fetch

  constructor(endpoint = 'https://cloudflare-dns.com/dns-query', fetchImpl?: typeof fetch) {
    this.#endpoint = endpoint
    // Wrapped: workerd throws "Illegal invocation" when the global fetch is called as a method.
    this.#fetch = fetchImpl ?? ((input, init) => fetch(input, init))
  }

  async txt(name: string): Promise<string[]> {
    const url = new URL(this.#endpoint)
    url.searchParams.set('name', name)
    url.searchParams.set('type', 'TXT')
    let body: DnsJson
    try {
      const response = await this.#fetch(url, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(5_000),
      })
      if (!response.ok) throw new DnsError(`resolver answered ${response.status}`)
      body = await response.json()
    } catch (error) {
      if (error instanceof DnsError) throw error
      throw new DnsError('resolver is unreachable', { cause: error, outage: true })
    }
    if (body.Status === NXDOMAIN) return []
    if (body.Status !== NOERROR)
      throw new DnsError(`resolver status ${String(body.Status)}`, { outage: false })
    return (body.Answer ?? [])
      .filter((answer) => answer.type === TXT && typeof answer.data === 'string')
      .map((answer) => joinTxt(answer.data!))
  }
}

/** A TXT answer may be split into several quoted strings: `"abc" "def"` is `abcdef`. */
export function joinTxt(data: string): string {
  const parts = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) =>
    match[1]!.replace(/\\(.)/g, '$1'),
  )
  return parts.length > 0 ? parts.join('') : data
}
