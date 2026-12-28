import { createRemoteJWKSet, customFetch, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Checks the `Cf-Access-Jwt-Assertion` token Cloudflare Access adds in front of /admin. */
export interface AccessVerifier {
  /** True only for a valid, unexpired token for this application. Never throws. */
  verify(token: string): Promise<boolean>
}

export interface AccessOptions {
  /** e.g. `example.cloudflareaccess.com`, with or without `https://`. */
  readonly teamDomain: string
  /** The Access application's AUD tag. */
  readonly audience: string
  readonly fetch?: typeof fetch
}

/** The team domain as a bare host, or null when it is not one. */
export function accessHost(teamDomain: string | undefined): string | null {
  const value = teamDomain
    ?.trim()
    .replace(/^https:\/\//i, '')
    .replace(/\/+$/, '')
    .toLowerCase()
  if (!value || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value)) return null
  return value
}

// One key set per team domain and isolate.
const shared = new Map<string, JWTVerifyGetKey>()

export class JwksAccessVerifier implements AccessVerifier {
  readonly #keys: JWTVerifyGetKey
  readonly #issuer: string
  readonly #audience: string

  constructor(host: string, audience: string, keys: JWTVerifyGetKey) {
    this.#issuer = `https://${host}`
    this.#audience = audience
    this.#keys = keys
  }

  /** Null when the team domain or audience is missing: then nothing passes. */
  static fromOptions(options: AccessOptions): JwksAccessVerifier | null {
    const host = accessHost(options.teamDomain)
    const audience = options.audience.trim()
    if (!host || !audience) return null
    const url = `https://${host}/cdn-cgi/access/certs`
    let keys = options.fetch ? undefined : shared.get(url)
    if (!keys) {
      keys = createRemoteJWKSet(new URL(url), {
        cacheMaxAge: 10 * 60_000,
        cooldownDuration: 30_000,
        timeoutDuration: 5_000,
        ...(options.fetch ? { [customFetch]: options.fetch } : {}),
      })
      if (!options.fetch) shared.set(url, keys)
    }
    return new JwksAccessVerifier(host, audience, keys)
  }

  async verify(token: string): Promise<boolean> {
    try {
      await jwtVerify(token, this.#keys, {
        issuer: this.#issuer,
        audience: this.#audience,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat'],
      })
      return true
    } catch {
      return false
    }
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The local-development bypass: `ADMIN_DEV_BYPASS=true` and a request to localhost. Production
 * requests reach the Worker through a Cloudflare hostname, so the bypass cannot apply there.
 */
export function devBypassApplies(flag: string | undefined, requestUrl: string): boolean {
  if (flag?.trim() !== 'true') return false
  return LOCAL_HOSTS.has(new URL(requestUrl).hostname)
}
