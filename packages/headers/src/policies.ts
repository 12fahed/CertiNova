import type { Directives } from './csp.ts'

export type AppName = 'web' | 'verify' | 'site'

/** What the policies depend on. URLs come from each app's build environment. */
export interface PolicyInput {
  /** Hash sources of the inline scripts in the built HTML. */
  readonly inlineScripts: readonly string[]
  /** Hash sources of `<style>` elements the app's scripts create at run time. */
  readonly runtimeStyles?: readonly string[]
  /** web: `VITE_SUPABASE_URL`. Unset: no accounts, no Supabase hosts. */
  readonly supabaseUrl?: string | undefined
  /** web and verify: `VITE_DIRECTORY_URL`. */
  readonly directoryUrl?: string | undefined
  /** web: a Turnstile site key is set. */
  readonly turnstile?: boolean
  /** site: a Cloudflare Web Analytics token is set. */
  readonly analytics?: boolean
}

export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com'
export const ANALYTICS_SCRIPT_ORIGIN = 'https://static.cloudflareinsights.com'
export const ANALYTICS_BEACON_ORIGIN = 'https://cloudflareinsights.com'
/** Public Google Sheets: the CSV export answers with a redirect to googleusercontent.com. */
export const GOOGLE_SHEETS = ['https://docs.google.com', 'https://*.googleusercontent.com']

/** The origin of a configured URL, or nothing when unset. Throws on a malformed one. */
export function originOf(url: string | undefined, name: string): string[] {
  const value = url?.trim()
  if (!value) return []
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error(`${name} is not a valid URL: "${value}"`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${name} must be an http(s) URL`)
  }
  return [parsed.origin]
}

/** The WebSocket origin for Supabase Realtime. */
const websocketOf = (origins: string[]) => origins.map((origin) => origin.replace(/^http/, 'ws'))

const BASE: Directives = {
  'default-src': ["'none'"],
  'base-uri': ["'none'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'form-action': ["'self'"],
}

export function cspFor(app: AppName, input: PolicyInput): Directives {
  const scripts = ["'self'", ...input.inlineScripts]
  const styles = ["'self'", ...(input.runtimeStyles ?? [])]
  const directory = originOf(input.directoryUrl, 'VITE_DIRECTORY_URL')
  switch (app) {
    case 'web': {
      const supabase = originOf(input.supabaseUrl, 'VITE_SUPABASE_URL')
      const turnstile = input.turnstile ? [TURNSTILE_ORIGIN] : []
      return {
        ...BASE,
        // wasm-unsafe-eval: SQLite, HarfBuzz and pdf.js compile WebAssembly; no JS eval.
        'script-src': [...scripts, "'wasm-unsafe-eval'", ...turnstile],
        'style-src': styles,
        'img-src': ["'self'", 'data:', 'blob:'],
        // data: for the small font subsets Vite inlines into the CSS.
        'font-src': ["'self'", 'data:'],
        // data: for the starter templates, which Vite inlines and the app reads with fetch().
        'connect-src': [
          "'self'",
          'data:',
          ...supabase,
          ...websocketOf(supabase),
          ...directory,
          ...GOOGLE_SHEETS,
        ],
        'worker-src': ["'self'"],
        ...(turnstile.length > 0 ? { 'frame-src': turnstile } : {}),
        'upgrade-insecure-requests': [],
      }
    }
    case 'verify':
      return {
        ...BASE,
        'script-src': [...scripts, "'wasm-unsafe-eval'"],
        'style-src': styles,
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'", ...directory],
        'worker-src': ["'self'"],
        'upgrade-insecure-requests': [],
      }
    case 'site':
      return {
        ...BASE,
        // Firefox checks <link rel=prefetch> against default-src, and VitePress prefetches the
        // next pages' chunks that way. Everything else is listed, or 'none' below.
        'default-src': ["'self'"],
        'frame-src': ["'none'"],
        'worker-src': ["'none'"],
        'media-src': ["'none'"],
        'script-src': [...scripts, ...(input.analytics ? [ANALYTICS_SCRIPT_ORIGIN] : [])],
        'style-src': styles,
        // The pre-rendered HTML has style attributes (code block colours, theme layout). They
        // cannot run script; <style> elements and stylesheets stay limited to 'self' and hashes.
        'style-src-attr': ["'unsafe-inline'"],
        'img-src': ["'self'", 'data:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'", ...(input.analytics ? [ANALYTICS_BEACON_ORIGIN] : [])],
        'upgrade-insecure-requests': [],
      }
  }
}

/** Tauri's IPC: `ipc://localhost` on Linux and macOS, `http://ipc.localhost` on Windows. */
export const TAURI_IPC = ['ipc:', 'http://ipc.localhost']

export type DesktopPolicyInput = Pick<
  PolicyInput,
  'inlineScripts' | 'runtimeStyles' | 'directoryUrl'
>

/**
 * The desktop app (apps/desktop, tauri.conf.json): the web app's policy without accounts,
 * plus Tauri's IPC. No upgrade-insecure-requests, which would turn the Windows IPC URL into
 * https. Tauri adds hashes and nonces for the scripts it injects.
 */
export function desktopCsp(input: DesktopPolicyInput): Directives {
  return {
    ...BASE,
    'script-src': ["'self'", ...input.inlineScripts, "'wasm-unsafe-eval'"],
    'style-src': ["'self'", ...(input.runtimeStyles ?? [])],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': [
      "'self'",
      'data:',
      ...TAURI_IPC,
      ...originOf(input.directoryUrl, 'VITE_DIRECTORY_URL'),
      ...GOOGLE_SHEETS,
    ],
    'worker-src': ["'self'"],
  }
}

/** Browser features nobody uses here. Verify keeps the camera for QR scanning. */
const DENIED_FEATURES = [
  'accelerometer',
  'autoplay',
  'camera',
  'display-capture',
  'encrypted-media',
  'geolocation',
  'gyroscope',
  'hid',
  'magnetometer',
  'microphone',
  'midi',
  'payment',
  'publickey-credentials-get',
  'screen-wake-lock',
  'serial',
  'usb',
  'xr-spatial-tracking',
]

export function permissionsPolicy(app: AppName): string {
  return DENIED_FEATURES.map((feature) =>
    app === 'verify' && feature === 'camera' ? 'camera=(self)' : `${feature}=()`,
  ).join(', ')
}

/** Every header except the CSP. */
export function securityHeaders(app: AppName): Record<string, string> {
  return {
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    // The verify URL's fragment is the certificate; nothing about it leaves. The web app keeps
    // the origin cross-site: Turnstile reads it to check the site key's hostname.
    'Referrer-Policy': app === 'web' ? 'strict-origin-when-cross-origin' : 'no-referrer',
    'Permissions-Policy': permissionsPolicy(app),
    // OPFS uses the sync-access-handle pool, which needs no cross-origin isolation (COEP).
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
}
