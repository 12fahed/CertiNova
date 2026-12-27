/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the verify app, used in verify links. Unset: the public verify app. */
  readonly VITE_VERIFY_ORIGIN?: string
  /** The directory Worker. Unset: verifiable certificates are hidden. */
  readonly VITE_DIRECTORY_URL?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** `true` shows "Continue with Google". */
  readonly VITE_AUTH_GOOGLE?: string
  /** Cloudflare Turnstile site key. Unset: no human check on the auth forms. */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** `desktop` for the Tauri build. Unset or anything else means the web app. */
  readonly VITE_PLATFORM?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
