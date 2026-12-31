export interface BrowserHints {
  readonly userAgent?: string
  readonly userAgentData?: { readonly brands?: readonly { brand: string; version: string }[] }
}

const UA_RULES: readonly (readonly [RegExp, string])[] = [
  [/\bEdg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/\bOPR\/(\d+)/, 'Opera'],
  [/\bSamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/\b(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/\bVersion\/(\d+).*\bSafari\//, 'Safari'],
]

const KNOWN_BRANDS = ['Microsoft Edge', 'Opera', 'Google Chrome', 'Brave', 'Chromium']

/** "Chrome 140": the browser and its major version, nothing finer. */
export function browserName(hints: BrowserHints): string {
  const brands = hints.userAgentData?.brands ?? []
  for (const known of KNOWN_BRANDS) {
    const found = brands.find((b) => b.brand === known)
    if (found) return `${known.replace(/^(Google|Microsoft) /, '')} ${found.version.split('.')[0]}`
  }
  const ua = hints.userAgent ?? ''
  for (const [pattern, name] of UA_RULES) {
    const match = pattern.exec(ua)
    if (match) return `${name} ${match[1]}`
  }
  return 'Unknown'
}
