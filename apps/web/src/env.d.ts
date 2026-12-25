/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_VERIFY_ORIGIN: string
  readonly VITE_DIRECTORY_URL: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** `desktop` for the Tauri build. Unset or anything else means the web app. */
  readonly VITE_PLATFORM?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
