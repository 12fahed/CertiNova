import type { Bindings } from '../bindings.ts'
import { SupabaseTeamStates, type TeamStateSource } from './team-states.ts'

export type ReconcileSetup =
  | { readonly ok: true; readonly source: TeamStateSource }
  | { readonly ok: false; readonly reason: 'not_configured' }

/** The reconcile needs Supabase and its token. Anything missing turns it off. */
export function reconcileSetup(env: Bindings): ReconcileSetup {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '')
  const anonKey = env.SUPABASE_ANON_KEY?.trim()
  const token = env.DIRECTORY_RECONCILE_TOKEN?.trim()
  if (!supabaseUrl || !anonKey || !token) return { ok: false, reason: 'not_configured' }
  return { ok: true, source: new SupabaseTeamStates({ supabaseUrl, anonKey, token }) }
}
