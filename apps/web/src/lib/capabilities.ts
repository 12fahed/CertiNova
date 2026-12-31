/**
 * What the app may offer on this platform and session. Shared Vue code checks these flags and
 * never the platform itself (ADR 018).
 *
 * The platform is fixed at build time: `VITE_PLATFORM=desktop` builds the desktop (Tauri) app,
 * anything else builds the web app. Accounts are configured at build time too (the Supabase
 * variables); without them the web app runs signed out with sign-in hidden. The auth state
 * changes at run time.
 */
export type Platform = 'web' | 'desktop'
export type AuthState = 'signed-out' | 'signed-in'

export interface Capabilities {
  readonly platform: Platform
  readonly signedIn: boolean
  /** Offer sign-in at all. Web only, with accounts configured. */
  readonly signIn: boolean
  /** Team workspaces, members and roles. Web, signed in. */
  readonly teams: boolean
  /**
   * Signed records, verification QR and verify links. Web, signed in, with the directory
   * configured. The workspace, role and device key are checked by `verifiableGate`.
   */
  readonly verifiableCertificates: boolean
  /** A QR code with the user's own text or link. Everywhere. */
  readonly plainQr: boolean
  /** Write files straight into a folder on disk. Desktop only. */
  readonly exportToFolder: boolean
  /** Use fonts installed on the computer. Desktop only. */
  readonly systemFonts: boolean
  /** Check for and install new versions of the app. Desktop only. */
  readonly updates: boolean
}

export function capabilitiesFor(
  platform: Platform,
  auth: AuthState,
  accounts = true,
  directory = true,
): Capabilities {
  const web = platform === 'web' && accounts
  const signedIn = web && auth === 'signed-in'
  return Object.freeze({
    platform,
    signedIn,
    signIn: web,
    teams: signedIn,
    verifiableCertificates: signedIn && directory,
    plainQr: true,
    exportToFolder: platform === 'desktop',
    systemFonts: platform === 'desktop',
    updates: platform === 'desktop',
  })
}

export function platformFromEnv(value: string | undefined): Platform {
  return value === 'desktop' ? 'desktop' : 'web'
}

export function detectPlatform(): Platform {
  return platformFromEnv(import.meta.env.VITE_PLATFORM)
}
