/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_VERIFY_ORIGIN: string
  readonly VITE_DIRECTORY_URL: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
