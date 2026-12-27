import { createClient } from '@supabase/supabase-js'
import { inject } from 'vitest'
import { uuidv7 } from '../ids.ts'
import type { TeamRole } from '../types.ts'
import { createTeamClient, type TeamClient } from '../supabase/client.ts'
import type { InviteRole } from '../supabase/invites.ts'
import { createTeamServices, type TeamServices } from '../supabase/services.ts'

export interface TestUser {
  id: string
  email: string
  name: string
  client: TeamClient
  services: TeamServices
}

const PASSWORD = 'local-test-password'

export function admin() {
  const env = inject('supabase')
  return createClient(env.url, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** A confirmed account, signed in on its own client. */
export async function signUp(name: string): Promise<TestUser> {
  const env = inject('supabase')
  const email = `${name.toLowerCase()}-${uuidv7()}@example.test`
  const created = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: name },
  })
  if (created.error) throw created.error
  const client = createTeamClient({ url: env.url, anonKey: env.anonKey, browser: false })
  const signedIn = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (signedIn.error) throw signedIn.error
  return {
    id: created.data.user.id,
    email,
    name,
    client,
    services: createTeamServices(client, { changes: { events: null } }),
  }
}

export interface TestTeam {
  teamId: string
  owner: TestUser
  admin: TestUser
  editor: TestUser
  viewer: TestUser
  as(role: TeamRole): TestUser
}

/** A new team with one member per role, joined through invite links. */
export async function teamWithRoles(): Promise<TestTeam> {
  const owner = await signUp('Owner')
  const team = await owner.services.teams.create('Contract team')
  const members: Partial<Record<InviteRole, TestUser>> = {}
  for (const role of ['admin', 'editor', 'viewer'] as const) {
    const user = await signUp(role[0]!.toUpperCase() + role.slice(1))
    const { token } = await owner.services.invites.create(team.id, role)
    await user.services.invites.accept(token)
    members[role] = user
  }
  const all = { owner, admin: members.admin!, editor: members.editor!, viewer: members.viewer! }
  return { teamId: team.id, ...all, as: (role) => all[role] }
}

/** Deletes the teams the users own (with their Storage objects), then the accounts. */
export async function dispose(team: TestTeam | null, ...users: TestUser[]): Promise<void> {
  const everyone = team ? [team.owner, team.admin, team.editor, team.viewer, ...users] : users
  for (const user of everyone) {
    for (const owned of await user.services.teams.list().catch(() => [])) {
      if (owned.role === 'owner') await user.services.teams.delete(owned.id).catch(() => undefined)
    }
    await admin().auth.admin.deleteUser(user.id)
  }
}
