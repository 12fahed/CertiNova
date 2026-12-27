import { afterAll } from 'vitest'
import { describeContentContract } from '../testing/content-contract.ts'
import { dispose, signUp, type TestUser } from '../testing/supabase.ts'

const users: TestUser[] = []
afterAll(() => dispose(null, ...users))

// Each case gets a new account and uses its team of one, which it owns: it may also issue.
describeContentContract('Supabase', async () => {
  const user = await signUp('Contract')
  users.push(user)
  const [team] = await user.services.teams.list()
  return { content: user.services.content(team!.id), workspaceId: team!.id }
})
