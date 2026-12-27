import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'

export type TeamClient = SupabaseClient<Database>

/** Bucket of team files: `<team_id>/<sha256>`. */
export const FILES_BUCKET = 'team-files'

/** PostgREST's `max_rows`: reads longer than this are paged. */
export const PAGE_SIZE = 1000

export interface TeamClientOptions {
  url: string
  anonKey: string
  /** Keep the session in localStorage and pick it up from sign-in links. Default true. */
  browser?: boolean
  fetch?: typeof fetch
}

/** Runs on the main thread: auth keeps its session and refresh timer there. */
export function createTeamClient(options: TeamClientOptions): TeamClient {
  const browser = options.browser ?? true
  return createClient<Database>(options.url, options.anonKey, {
    auth: {
      persistSession: browser,
      autoRefreshToken: browser,
      detectSessionInUrl: browser,
      flowType: 'pkce',
    },
    ...(options.fetch ? { global: { fetch: options.fetch } } : {}),
  })
}
