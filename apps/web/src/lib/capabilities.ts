/**
 * What the app may offer on this platform and session. Shared Vue code checks these flags and
 * never the platform itself (ADR 018).
 *
 * The platform is fixed at build time: `VITE_PLATFORM=desktop` builds the desktop (Tauri) app,
 * anything else builds the web app. The auth state changes at run time.
 */
export type Platform = 'web' | 'desktop'
export type AuthState = 'signed-out' | 'signed-in'

export interface Capabilities {
  readonly platform: Platform
  readonly signedIn: boolean
  /** Offer sign-in at all. Web only. */
  readonly signIn: boolean
  /** Team workspaces, members and roles. Web, signed in. */
  readonly teams: boolean
  /** Signed records, verification QR and verify links. Web, signed in (role checks come later). */
  readonly verifiableCertificates: boolean
  /** A QR code with the user's own text or link. Everywhere. */
  readonly plainQr: boolean
  /** Write files straight into a folder on disk. Desktop only. */
  readonly exportToFolder: boolean
  /** Use fonts installed on the computer. Desktop only. */
  readonly systemFonts: boolean
}

export function capabilitiesFor(platform: Platform, auth: AuthState): Capabilities {
  const web = platform === 'web'
  const signedIn = web && auth === 'signed-in'
  return Object.freeze({
    platform,
    signedIn,
    signIn: web,
    teams: signedIn,
    verifiableCertificates: signedIn,
    plainQr: true,
    exportToFolder: !web,
    systemFonts: !web,
  })
}

export function platformFromEnv(value: string | undefined): Platform {
  return value === 'desktop' ? 'desktop' : 'web'
}

export function detectPlatform(): Platform {
  return platformFromEnv(import.meta.env.VITE_PLATFORM)
}
