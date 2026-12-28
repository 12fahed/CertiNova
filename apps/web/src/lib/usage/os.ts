import type { OsFamily } from '@certinova/directory-client'

/** What the browser tells about itself. Read on the device; only the family is ever sent. */
export interface NavigatorHints {
  readonly userAgent?: string
  readonly platform?: string
  readonly maxTouchPoints?: number
  readonly userAgentData?: { readonly platform?: string }
}

const HINT_PLATFORMS: Readonly<Record<string, OsFamily>> = {
  windows: 'windows',
  macos: 'macos',
  linux: 'linux',
  android: 'android',
  ios: 'ios',
  'chrome os': 'chromeos',
  chromeos: 'chromeos',
}

/** A coarse operating system family from the navigator. */
export function osFamily(nav: NavigatorHints): OsFamily {
  const hinted = nav.userAgentData?.platform?.trim().toLowerCase()
  if (hinted && hinted in HINT_PLATFORMS) return HINT_PLATFORMS[hinted]!

  const ua = nav.userAgent ?? ''
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  if (/\bCrOS\b/.test(ua)) return 'chromeos'
  if (/windows/i.test(ua)) return 'windows'
  if (/macintosh|mac os x/i.test(ua)) {
    // iPadOS asks for desktop sites with a Mac user agent; Macs have no touch screen.
    return (nav.maxTouchPoints ?? 0) > 1 ? 'ios' : 'macos'
  }
  if (/linux|x11/i.test(ua)) return 'linux'

  const platform = nav.platform ?? ''
  if (/^win/i.test(platform)) return 'windows'
  if (/^mac/i.test(platform)) return 'macos'
  if (/linux/i.test(platform)) return 'linux'
  return 'other'
}

export function currentOsFamily(): OsFamily {
  return typeof navigator === 'undefined' ? 'other' : osFamily(navigator as NavigatorHints)
}
