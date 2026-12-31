import { afterAll, describe, expect, it } from 'vitest'
import { blockingTeams } from './account.ts'
import { FILES_BUCKET } from './client.ts'
import { admin, dispose, signUp, type TestUser } from '../testing/supabase.ts'

const users: TestUser[] = []
afterAll(() => dispose(null, ...users))

async function addFile(user: TestUser, teamId: string): Promise<void> {
  await user.services.content(teamId).assets.create({
    workspaceId: teamId,
    kind: 'image',
    name: 'Logo',
    mime: 'image/png',
    bytes: Uint8Array.of(1, 2, 3),
  })
}

async function storedFiles(teamId: string): Promise<number> {
  const { data } = await admin().storage.from(FILES_BUCKET).list(teamId)
  return (data ?? []).length
}

describe('account deletion', () => {
  it('waits for shared teams to be handed over, then deletes the account and its teams of one', async () => {
    const owner = await signUp('Closing')
    const member = await signUp('Staying')
    users.push(owner, member)
    const [solo] = await owner.services.teams.list()
    await addFile(owner, solo!.id)
    const shared = await owner.services.teams.create('Shared')
    await addFile(owner, shared.id)
    const { token } = await owner.services.invites.create(shared.id, 'admin')
    await member.services.invites.accept(token)

    expect(await owner.services.account.deletionCheck()).toEqual([
      { id: solo!.id, name: solo!.name, outcome: 'delete' },
      { id: shared.id, name: 'Shared', outcome: 'blocks' },
    ])
    const refused = await owner.services.account.deleteAccount().catch((error: unknown) => error)
    expect(refused).toMatchObject({ code: 'conflict', reason: 'owns_shared_teams' })
    expect(blockingTeams(refused)).toEqual([{ id: shared.id, name: 'Shared' }])
    // Nothing was removed while refused.
    expect(await storedFiles(solo!.id)).toBe(1)

    await owner.services.members.transferOwnership(shared.id, member.id)
    await owner.services.account.deleteAccount()

    const { data } = await admin().auth.admin.getUserById(owner.id)
    expect(data.user).toBeNull()
    expect(await storedFiles(solo!.id)).toBe(0)
    expect(await storedFiles(shared.id)).toBe(1)
    const members = await member.services.members.list(shared.id)
    expect(members.map((m) => [m.userId, m.role])).toEqual([[member.id, 'owner']])
    expect((await member.services.teams.list()).map((t) => t.id)).toContain(shared.id)
  })
})
