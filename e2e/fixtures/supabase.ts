import { randomBytes, randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const env = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set: run the specs through playwright test`)
  return value
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

export function adminClient(): SupabaseClient {
  return createClient(env('E2E_SUPABASE_URL'), env('E2E_SUPABASE_SERVICE_KEY'), noSession)
}

export interface TestUser {
  readonly id: string
  readonly email: string
  readonly password: string
  readonly name: string
  /** Signed in as this user, for seeding through RLS. */
  readonly client: SupabaseClient
}

/** A confirmed account on the local stack, `e2e-…@example.test`, with a throwaway password. */
export async function createUser(label: string): Promise<TestUser> {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const email = `e2e-${slug}-${randomUUID().slice(0, 8)}@example.test`
  const password = randomBytes(18).toString('base64url')
  const name = `${label} Tester`
  const created = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name },
  })
  if (created.error) throw created.error
  const client = createClient(env('E2E_SUPABASE_URL'), env('E2E_SUPABASE_ANON_KEY'), noSession)
  const signed = await client.auth.signInWithPassword({ email, password })
  if (signed.error) throw signed.error
  return { id: created.data.user.id, email, password, name, client }
}

/**
 * Deletes the account the way the app does: the files of its teams of one, then
 * delete_my_account(). Accounts already deleted (by the spec) are skipped.
 */
export async function deleteUser(user: TestUser): Promise<void> {
  const admin = adminClient()
  const found = await admin.auth.admin.getUserById(user.id)
  if (found.error || !found.data.user) return
  const check = await user.client.rpc('account_deletion_check')
  for (const team of (check.data ?? []) as { team_id: string; outcome: string }[]) {
    if (team.outcome !== 'delete') continue
    const listed = await admin.storage.from('team-files').list(team.team_id, { limit: 1000 })
    const paths = (listed.data ?? []).map((object) => `${team.team_id}/${object.name}`)
    if (paths.length > 0) await admin.storage.from('team-files').remove(paths)
  }
  const deleted = await user.client.rpc('delete_my_account')
  // Fallback for accounts the RPC refuses (a shared team): remove the account directly.
  if (deleted.error) await admin.auth.admin.deleteUser(user.id)
}

export function must<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error
  return result.data
}
