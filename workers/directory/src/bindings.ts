export interface Bindings {
  DB: D1Database
  /** Anonymous usage events and their daily totals (ADR 019). Never holds IPs. */
  METRICS: D1Database

  // Rate limiters ([[ratelimits]] in wrangler.toml). Missing bindings allow every request.
  RL_PUBLIC?: RateLimit
  RL_WRITE?: RateLimit
  RL_REPORT?: RateLimit
  RL_EVENTS_IP?: RateLimit
  RL_EVENTS_INSTALL?: RateLimit

  /** Comma-separated origins of the web and verify apps. */
  ALLOWED_ORIGINS: string
  SUPABASE_URL: string
  /** The anon (publishable) key. Public; PostgREST needs it next to the user's token. */
  SUPABASE_ANON_KEY: string
  /** Optional. Defaults to `${SUPABASE_URL}/auth/v1`. */
  SUPABASE_JWT_ISSUER?: string

  /** Secret: base64url 32-byte Ed25519 seed that signs revocation lists. */
  DIRECTORY_SIGNING_KEY: string

  STORAGE_S3_ENDPOINT: string
  STORAGE_S3_REGION: string
  STORAGE_BUCKET_DESIGNS: string
  STORAGE_BUCKET_BACKUPS: string
  /** Secret. */
  STORAGE_ACCESS_KEY_ID: string
  /** Secret. */
  STORAGE_SECRET_ACCESS_KEY: string

  /** Cloudflare Access team domain, e.g. `example.cloudflareaccess.com`. Guards /admin. */
  ACCESS_TEAM_DOMAIN?: string
  /** The Access application's audience (AUD) tag. */
  ACCESS_AUD?: string
  /** `true` skips the Access check for requests to localhost only. Local development. */
  ADMIN_DEV_BYPASS?: string
}
