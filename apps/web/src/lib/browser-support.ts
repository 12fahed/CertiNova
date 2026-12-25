/** Feature checks the app needs before it can run. No user-agent sniffing. */
export type FeatureReason =
  | 'es2022'
  | 'secure-context'
  | 'workers'
  | 'module-workers'
  | 'opfs'
  | 'web-locks'
  | 'compression-streams'
  | 'indexeddb'

/**
 * `unsupported` reasons from `@certinova/storage` (web/protocol.ts `UnsupportedReason`).
 * Kept as strings here so the shell does not depend on the storage package yet.
 */
export type StorageReason =
  | 'no-worker'
  | 'no-web-locks'
  | 'no-opfs'
  | 'no-sync-access-handle'
  | 'storage-blocked'
  | 'storage-full'
  | 'schema-too-new'
  | 'init-failed'

export type SupportReason = FeatureReason | StorageReason | 'unknown'

export interface SupportReport {
  ok: boolean
  missing: FeatureReason[]
}

export interface SupportMessage {
  title: string
  detail: string
  /** True when another browser would help, so the page lists supported browsers. */
  suggestBrowsers: boolean
}

export const supportedBrowsers: readonly string[] = [
  'Chrome, last 2 versions',
  'Edge, last 2 versions',
  'Firefox, last 2 versions',
  'Safari 17 or newer',
]

type Env = typeof globalThis

function hasEs2022(env: Env): boolean {
  return (
    typeof env.Object?.hasOwn === 'function' &&
    typeof env.Array?.prototype.at === 'function' &&
    typeof env.String?.prototype.at === 'function' &&
    typeof env.structuredClone === 'function'
  )
}

/** Reads the worker `type` option without starting a worker; only module-worker engines read it. */
export function supportsModuleWorkers(env: Env = globalThis): boolean {
  if (typeof env.Worker !== 'function') return false
  let supported = false
  const options = {
    get type(): WorkerType {
      supported = true
      return 'module'
    },
  }
  try {
    new env.Worker('blob://', options).terminate()
  } catch {
    // The bogus URL throws after the options were read.
  }
  return supported
}

const checks: Record<FeatureReason, (env: Env) => boolean> = {
  es2022: hasEs2022,
  'secure-context': (env) => env.isSecureContext === true,
  workers: (env) => typeof env.Worker === 'function',
  'module-workers': supportsModuleWorkers,
  opfs: (env) => typeof env.navigator?.storage?.getDirectory === 'function',
  'web-locks': (env) => typeof env.navigator?.locks?.request === 'function',
  'compression-streams': (env) =>
    typeof env.CompressionStream === 'function' && typeof env.DecompressionStream === 'function',
  indexeddb: (env) => typeof env.indexedDB === 'object' && env.indexedDB !== null,
}

export function checkBrowserSupport(env: Env = globalThis): SupportReport {
  const missing = (Object.keys(checks) as FeatureReason[]).filter((reason) => {
    try {
      return !checks[reason](env)
    } catch {
      return true
    }
  })
  return { ok: missing.length === 0, missing }
}

const outdated = 'This browser is missing a feature CertiNova needs.'

const update: SupportMessage = {
  title: 'Update your browser',
  detail: outdated,
  suggestBrowsers: true,
}

const noStorage: SupportMessage = {
  title: 'This browser cannot store your work',
  detail:
    'CertiNova saves projects in private browser storage on your device. This browser does not offer it.',
  suggestBrowsers: true,
}

const messages: Record<SupportReason, SupportMessage> = {
  es2022: update,
  workers: update,
  'module-workers': update,
  'web-locks': update,
  'compression-streams': update,
  opfs: noStorage,
  indexeddb: {
    title: 'Storage is turned off',
    detail:
      'CertiNova keeps your work in browser storage, and it is not available. Check that site data is allowed, or try another browser.',
    suggestBrowsers: true,
  },
  'secure-context': {
    title: 'Open CertiNova over HTTPS',
    detail:
      'Browsers allow on-device storage only on secure pages. Open the https:// address of CertiNova.',
    suggestBrowsers: false,
  },
  'no-worker': update,
  'no-web-locks': update,
  'no-opfs': noStorage,
  'no-sync-access-handle': noStorage,
  'storage-blocked': {
    title: 'Storage is blocked',
    detail:
      'The browser refused to store data for CertiNova. This usually happens in a private window. Open CertiNova in a normal window, or allow site data for this site, then reload.',
    suggestBrowsers: false,
  },
  'storage-full': {
    title: 'Your device storage is full',
    detail: 'Free some space on this device, then reload CertiNova.',
    suggestBrowsers: false,
  },
  'schema-too-new': {
    title: 'Reload to get the latest CertiNova',
    detail:
      'Your projects were saved by a newer version of CertiNova. Reload the page to update the app.',
    suggestBrowsers: false,
  },
  'init-failed': {
    title: 'Your projects could not be opened',
    detail:
      'The on-device database did not start. Reload the page. If this keeps happening, try another browser.',
    suggestBrowsers: true,
  },
  unknown: {
    title: 'CertiNova cannot start here',
    detail: 'Something this app needs is not available in this browser.',
    suggestBrowsers: true,
  },
}

export function isSupportReason(code: string): code is SupportReason {
  return Object.hasOwn(messages, code)
}

/** Maps any reason code, including the storage layer's `unsupported` result, to a message. */
export function messageForReason(code: string): SupportMessage {
  return messages[isSupportReason(code) ? code : 'unknown']
}

/** Normalises codes for display: unknown codes collapse to `unknown`, duplicates are dropped. */
export function normaliseReasons(codes: readonly string[]): SupportReason[] {
  const reasons = codes.map((code) => (isSupportReason(code) ? code : 'unknown'))
  return [...new Set(reasons.length > 0 ? reasons : (['unknown'] as SupportReason[]))]
}
