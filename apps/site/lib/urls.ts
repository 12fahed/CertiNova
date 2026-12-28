/** Public addresses the site links to. One source of truth, set by build env. */
export interface SiteUrls {
  /** This site (landing, docs, legal pages). */
  site: string
  /** The web app. */
  app: string
  /** The verify page. */
  verify: string
  /** The directory Worker. */
  directory: string
  /** The GitHub repository. */
  github: string
}

export type UrlEnv = Readonly<Record<string, string | undefined>>

/** Local dev servers. The real domains come with the production setup. */
export const DEV_URLS: Readonly<SiteUrls> = {
  site: 'http://localhost:5175',
  app: 'http://localhost:5173',
  verify: 'http://localhost:5174',
  directory: 'http://localhost:8787',
  github: 'https://github.com/12fahed/CertiNova',
}

export const URL_ENV_KEYS: Readonly<Record<keyof SiteUrls, string>> = {
  site: 'SITE_URL',
  app: 'APP_URL',
  verify: 'VERIFY_URL',
  directory: 'DIRECTORY_URL',
  github: 'GITHUB_URL',
}

export interface ResolvedUrls {
  urls: SiteUrls
  /** Env keys that were not set, so a dev default was used. */
  defaulted: string[]
}

/** Checks an address and drops a trailing slash, so `${url}/path` joins cleanly. */
export function normalizeUrl(value: string, key: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(`${key} is not a valid URL: "${value}"`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`${key} must start with https:// or http://`)
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error(`${key} must be a plain address without a query, fragment or credentials`)
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

export function resolveSiteUrls(env: UrlEnv): ResolvedUrls {
  const urls = { ...DEV_URLS }
  const defaulted: string[] = []
  for (const name of Object.keys(URL_ENV_KEYS) as (keyof SiteUrls)[]) {
    const key = URL_ENV_KEYS[name]
    const value = env[key]?.trim()
    if (value) urls[name] = normalizeUrl(value, key)
    else if (name !== 'github') defaulted.push(key)
  }
  return { urls, defaulted }
}

/** GitHub Releases, where desktop builds and release notes are published. */
export function releasesUrl(urls: Pick<SiteUrls, 'github'>): string {
  return `${urls.github}/releases`
}

const ALIASES: Readonly<Record<string, (urls: SiteUrls) => string>> = {
  'app:': (u) => u.app,
  'verify:': (u) => u.verify,
  'github:': (u) => u.github,
  'releases:': (u) => releasesUrl(u),
  'directory:': (u) => u.directory,
}

/**
 * Expands a link alias such as `app:/` or `github:/blob/main/SECURITY.md` into a full URL.
 * Returns null for any other link.
 */
export function expandUrlAlias(href: string, urls: SiteUrls): string | null {
  const colon = href.indexOf(':')
  if (colon < 1) return null
  const resolve = ALIASES[href.slice(0, colon + 1)]
  if (!resolve) return null
  const rest = href.slice(colon + 1)
  if (rest !== '' && !/^[/?#]/.test(rest)) return null
  const base = resolve(urls)
  return rest === '/' ? `${base}/` : `${base}${rest}`
}

interface MdToken {
  type: string
  children: MdToken[] | null
  attrGet(name: string): string | null
  attrSet(name: string, value: string): void
}

interface MdLike {
  core: { ruler: { push(name: string, rule: (state: { tokens: MdToken[] }) => void): void } }
}

/** markdown-it plugin: lets pages link with `[Open the app](app:/)` instead of hard-coded URLs. */
export function urlAliasPlugin(urls: SiteUrls) {
  const rewrite = (tokens: MdToken[]) => {
    for (const token of tokens) {
      if (token.type === 'link_open') {
        const href = token.attrGet('href')
        const expanded = href ? expandUrlAlias(href, urls) : null
        if (expanded) token.attrSet('href', expanded)
      }
      if (token.children) rewrite(token.children)
    }
  }
  return (md: MdLike) => {
    md.core.ruler.push('certinova_url_aliases', (state) => rewrite(state.tokens))
  }
}
