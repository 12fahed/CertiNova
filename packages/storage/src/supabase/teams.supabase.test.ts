import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { TeamChange } from './changes.ts'
import { FILES_BUCKET } from './client.ts'
import { TeamFiles } from './files.ts'
import { LockKeeper } from './locks.ts'
import {
  admin,
  dispose,
  signUp,
  teamWithRoles,
  type TestTeam,
  type TestUser,
} from '../testing/supabase.ts'

let team: TestTeam
const extra: TestUser[] = []

beforeAll(async () => {
  team = await teamWithRoles()
})
afterAll(() => dispose(team, ...extra))

const content = (user: TestUser) => user.services.content(team.teamId)

async function seedProject(user: TestUser = team.editor) {
  const project = await content(user).projects.create({ workspaceId: team.teamId, name: 'P' })
  const design = await content(user).designs.create({
    projectId: project.id,
    name: 'D',
    document: { v: 1 },
  })
  return { project, design }
}

function waitFor<T>(check: () => T | undefined, what: string, ms = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const timer = setInterval(() => {
      const value = check()
      if (value !== undefined) {
        clearInterval(timer)
        resolve(value)
      } else if (Date.now() - started > ms) {
        clearInterval(timer)
        reject(new Error(`Timed out waiting for ${what}`))
      }
    }, 50)
  })
}

describe('teams and members', () => {
  it('lists the team with each member’s role', async () => {
    for (const role of ['owner', 'admin', 'editor', 'viewer'] as const) {
      const teams = await team.as(role).services.teams.list()
      expect(teams.find((t) => t.id === team.teamId)?.role).toBe(role)
    }
    const members = await team.viewer.services.members.list(team.teamId)
    expect(members.map((m) => [m.role, m.name])).toEqual([
      ['owner', 'Owner'],
      ['admin', 'Admin'],
      ['editor', 'Editor'],
      ['viewer', 'Viewer'],
    ])
    expect(members[0]!.email).toBe(team.owner.email)
  })

  it('lets admins rename the team, not editors', async () => {
    expect(await team.admin.services.teams.rename(team.teamId, 'Renamed')).toMatchObject({
      name: 'Renamed',
      role: 'admin',
    })
    await expect(team.editor.services.teams.rename(team.teamId, 'No')).rejects.toMatchObject({
      code: 'forbidden',
    })
  })

  it('changes roles, keeps the last owner and caps owned teams', async () => {
    const owner = team.owner.services.members
    expect(await owner.setRole(team.teamId, team.viewer.id, 'editor')).toMatchObject({
      role: 'editor',
    })
    await owner.setRole(team.teamId, team.viewer.id, 'viewer')
    await expect(
      team.admin.services.members.setRole(team.teamId, team.owner.id, 'viewer'),
    ).rejects.toMatchObject({ code: 'forbidden' })
    await expect(team.owner.services.members.leave(team.teamId)).rejects.toMatchObject({
      code: 'conflict',
      reason: 'last_owner',
    })

    const capped = await signUp('Capped')
    extra.push(capped)
    await capped.services.teams.create('Two')
    await capped.services.teams.create('Three')
    await expect(capped.services.teams.create('Four')).rejects.toMatchObject({
      code: 'limit',
      reason: 'team_limit',
    })
    expect(await capped.services.limits.limits()).toMatchObject({ ownedTeams: 3, members: 10 })
  })

  it('invites, previews, accepts, revokes and removes', async () => {
    const guest = await signUp('Guest')
    extra.push(guest)
    const { token, invite } = await team.admin.services.invites.create(team.teamId, 'editor')
    expect(invite).toMatchObject({ role: 'editor', teamId: team.teamId })
    expect(
      (await team.viewer.services.invites.listPending(team.teamId)).map((i) => i.id),
    ).toContain(invite.id)
    expect(await guest.services.invites.preview(token)).toMatchObject({
      teamName: 'Renamed',
      role: 'editor',
      status: 'pending',
    })
    await expect(team.editor.services.invites.create(team.teamId, 'viewer')).rejects.toMatchObject({
      code: 'forbidden',
    })
    await expect(team.admin.services.invites.create(team.teamId, 'admin')).rejects.toMatchObject({
      code: 'forbidden',
    })
    expect(await guest.services.invites.accept(token)).toEqual({
      teamId: team.teamId,
      role: 'editor',
    })
    await expect(guest.services.invites.accept(token)).rejects.toMatchObject({
      reason: 'invite_used',
    })
    await expect(guest.services.invites.preview('x'.repeat(43))).rejects.toMatchObject({
      code: 'not-found',
      reason: 'invite_not_found',
    })

    const revoked = await team.owner.services.invites.create(team.teamId, 'viewer')
    expect(await team.owner.services.invites.revoke(revoked.invite.id)).toBe(true)
    await expect(guest.services.invites.accept(revoked.token)).rejects.toMatchObject({
      reason: 'invite_revoked',
    })

    expect((await team.owner.services.limits.usage(team.teamId)).members).toBe(5)
    await team.admin.services.members.remove(team.teamId, guest.id)
    await expect(
      team.editor.services.members.remove(team.teamId, team.viewer.id),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect((await team.owner.services.members.list(team.teamId)).length).toBe(4)
  })

  it('transfers ownership', async () => {
    const owner = await signUp('First')
    const heir = await signUp('Heir')
    extra.push(owner, heir)
    const created = await owner.services.teams.create('Handover')
    const { token } = await owner.services.invites.create(created.id, 'admin')
    await heir.services.invites.accept(token)
    await owner.services.members.transferOwnership(created.id, heir.id)
    const roles = (await heir.services.members.list(created.id)).map((m) => [m.userId, m.role])
    expect(roles).toEqual([
      [heir.id, 'owner'],
      [owner.id, 'admin'],
    ])
    await owner.services.members.leave(created.id)
    expect((await owner.services.teams.list()).some((t) => t.id === created.id)).toBe(false)
  })
})

describe('roles and content', () => {
  it('lets editors write but not issue, and viewers only read', async () => {
    const { project, design } = await seedProject()
    await expect(
      content(team.editor).batches.create({ projectId: project.id, kind: 'plain' }),
    ).rejects.toMatchObject({ code: 'forbidden', reason: 'forbidden' })
    await expect(
      content(team.viewer).projects.create({ workspaceId: team.teamId, name: 'No' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    await expect(
      content(team.viewer).designs.update(design.id, { name: 'No' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    await expect(content(team.viewer).designVersions.save(design.id)).rejects.toMatchObject({
      code: 'forbidden',
    })
    await expect(
      content(team.viewer).recipients.createList({ projectId: project.id, name: 'L', columns: [] }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect((await content(team.viewer).designs.get(design.id))?.name).toBe('D')
    const batch = await content(team.admin).batches.create({ projectId: project.id, kind: 'plain' })
    expect(batch.status).toBe('draft')
    const signed = await content(team.admin).batches.create({
      projectId: project.id,
      kind: 'verifiable',
      keyId: 'c4'.repeat(8),
    })
    expect((await content(team.viewer).batches.get(signed.id))?.keyId).toBe('c4'.repeat(8))
    await expect(
      content(team.admin).batches.create({ projectId: project.id, kind: 'plain', keyId: 'x' }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(content(team.editor).projects.delete(project.id)).rejects.toMatchObject({
      code: 'conflict',
      reason: 'project_has_batches',
    })
    await expect(content(team.editor).batches.delete(batch.id)).rejects.toMatchObject({
      code: 'forbidden',
    })
  })

  it('hides teams from outsiders', async () => {
    const outsider = await signUp('Outsider')
    extra.push(outsider)
    const { design } = await seedProject()
    expect(await outsider.services.content(team.teamId).designs.get(design.id)).toBeNull()
    await expect(outsider.services.locks.acquire(design.id)).rejects.toMatchObject({
      code: 'not-found',
    })
  })

  it('pages reads past 1000 rows and issues large batches in chunks', async () => {
    const { project } = await seedProject()
    const rows = Array.from({ length: 2500 }, (_, i) => ({ Name: `R${i}` }))
    const list = await content(team.editor).recipients.createList({
      projectId: project.id,
      name: 'Big',
      columns: ['Name'],
      rows,
    })
    expect(list.rowCount).toBe(2500)
    const all = await content(team.viewer).recipients.rows(list.id)
    expect(all).toHaveLength(2500)
    expect(all.at(-1)?.values['Name']).toBe('R2499')
    const page = await content(team.viewer).recipients.rows(list.id, { offset: 998, limit: 1004 })
    expect(page.map((r) => r.position)).toEqual(Array.from({ length: 1004 }, (_, i) => 998 + i))

    const batch = await content(team.admin).batches.create({
      projectId: project.id,
      kind: 'plain',
      status: 'issued',
      rows: rows.map((values) => ({ values, record: Uint8Array.of(7) })),
    })
    expect(batch).toMatchObject({ status: 'issued', rowCount: 2500 })
    const batchRows = await content(team.viewer).batches.rows(batch.id)
    expect(batchRows.map((r) => r.position)).toEqual(Array.from({ length: 2500 }, (_, i) => i))
    expect(batchRows[2499]?.record).toEqual(Uint8Array.of(7))
  })

  it('maps limits from Storage and the database', async () => {
    const big = new Uint8Array(50 * 1024 * 1024 + 1)
    await expect(
      content(team.editor).assets.create({
        workspaceId: team.teamId,
        kind: 'image',
        name: 'Huge',
        mime: 'image/png',
        bytes: big,
      }),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(content(team.editor).settings.get('theme', null)).rejects.toMatchObject({
      code: 'unsupported',
    })
    await expect(
      content(team.editor).keys.create({
        workspaceId: team.teamId,
        label: 'K',
        publicKey: Uint8Array.of(1),
      }),
    ).rejects.toMatchObject({ code: 'unsupported' })
  })
})

describe('design locks', () => {
  it('blocks another editor while held, and admins break it', async () => {
    const { design } = await seedProject()
    const lock = await team.editor.services.locks.acquire(design.id)
    expect(lock).toMatchObject({ designId: design.id, holder: team.editor.id })
    await expect(team.admin.services.locks.acquire(design.id)).rejects.toMatchObject({
      code: 'locked',
      detail: team.editor.id,
    })
    await expect(
      content(team.admin).designs.update(design.id, { document: { v: 2 } }),
    ).rejects.toMatchObject({ code: 'locked', reason: 'design_locked' })
    expect((await content(team.admin).designs.update(design.id, { name: 'Ok' })).name).toBe('Ok')
    expect((await team.viewer.services.locks.get(design.id))?.holder).toBe(team.editor.id)

    await expect(team.editor.services.locks.break(design.id)).rejects.toMatchObject({
      code: 'forbidden',
    })
    expect(await team.admin.services.locks.break(design.id)).toBe(true)
    await team.admin.services.locks.acquire(design.id)
    await expect(team.editor.services.locks.renew(design.id)).rejects.toMatchObject({
      code: 'design-lock-lost',
      detail: team.admin.id,
    })
    expect(await team.admin.services.locks.release(design.id)).toBe(true)
    expect(await team.viewer.services.locks.get(design.id)).toBeNull()
  })

  it('keeps a lock with LockKeeper and reports when it is taken', async () => {
    const { design } = await seedProject()
    const lost: string[] = []
    const keeper = new LockKeeper(team.editor.services.locks, design.id, {
      intervalMs: 200,
      onLost: (error) => lost.push(error.code),
    })
    await keeper.start()
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(keeper.held).toBe(true)
    await team.owner.services.locks.break(design.id)
    await team.owner.services.locks.acquire(design.id)
    await waitFor(() => (lost.length ? lost : undefined), 'the lost lock')
    expect(lost).toEqual(['design-lock-lost'])
    expect(keeper.held).toBe(false)
    await keeper.stop()
    await team.owner.services.locks.release(design.id)
  })
})

describe('realtime', () => {
  it('sends the team’s changes and reports the connection', async () => {
    const changes: TeamChange[] = []
    const feed = team.viewer.services.changes
    const unsubscribe = feed.subscribe(team.teamId, (change) => changes.push(change))
    await waitFor(() => (feed.status.value === 'online' ? true : undefined), 'online', 30_000)

    // Right after the stack starts, Realtime needs a while before it streams changes: write
    // until the first insert arrives.
    const created: string[] = []
    let seen: TeamChange | undefined
    for (let tries = 0; !seen && tries < 40; tries++) {
      const next = await content(team.editor).folders.create({
        workspaceId: team.teamId,
        name: `Live ${tries}`,
      })
      created.push(next.id)
      seen = await waitFor(
        () => changes.find((c) => c.table === 'folders' && c.event === 'insert'),
        'the insert',
        2_000,
      ).catch(() => undefined)
    }
    const folder = { id: created.at(-1)! }
    seen = await waitFor(
      () => changes.find((c) => c.table === 'folders' && c.id === folder.id),
      'the last insert',
    )
    expect(seen).toMatchObject({ teamId: team.teamId, id: folder.id })

    const other = await signUp('Elsewhere')
    extra.push(other)
    const [ownTeam] = await other.services.teams.list()
    await other.services
      .content(ownTeam!.id)
      .folders.create({ workspaceId: ownTeam!.id, name: 'Not yours' })
    await content(team.editor).folders.update(folder.id, { name: 'Live 2' })
    await waitFor(
      () => changes.find((c) => c.table === 'folders' && c.event === 'update'),
      'the update',
    )
    await content(team.editor).folders.delete(folder.id)
    await waitFor(
      () => changes.find((c) => c.table === 'folders' && c.event === 'delete'),
      'the delete',
    )
    const inserted = changes.filter((c) => c.table === 'folders' && c.event === 'insert')
    expect(inserted.every((c) => created.includes(c.id!))).toBe(true)

    unsubscribe()
    expect(feed.status.value).toBe('online')
  })
})

describe('team delete', () => {
  it('removes the team’s files before the team', async () => {
    const owner = await signUp('Leaving')
    extra.push(owner)
    const created = await owner.services.teams.create('Short-lived')
    const asset = await owner.services.content(created.id).assets.create({
      workspaceId: created.id,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes: Uint8Array.of(1, 2, 3),
    })
    const bucket = owner.client.storage.from(FILES_BUCKET)
    expect((await bucket.list(created.id)).data?.map((f) => f.name)).toEqual([asset.sha256])
    await owner.services.teams.delete(created.id)
    expect((await owner.services.teams.list()).some((t) => t.id === created.id)).toBe(false)
    const { data } = await admin().storage.from(FILES_BUCKET).list(created.id)
    expect(data ?? []).toEqual([])
  })
})

describe('team storage', () => {
  it('counts objects left behind until they are removed', async () => {
    const owner = await signUp('Storage')
    extra.push(owner)
    const [own] = await owner.services.teams.list()
    const teamId = own!.id
    const bytes = Uint8Array.of(1, 2, 3, 4, 5)
    const asset = await owner.services.content(teamId).assets.create({
      workspaceId: teamId,
      kind: 'image',
      name: 'Logo',
      mime: 'image/png',
      bytes,
    })
    expect((await owner.services.limits.usage(teamId)).storageBytes).toBe(5)

    // A client that deletes the rows and skips removing the object.
    const released = await owner.client.rpc('delete_asset', { asset_id: asset.id })
    expect(released.data).toEqual([asset.sha256])
    expect((await owner.services.limits.usage(teamId)).storageBytes).toBe(5)

    const files = new TeamFiles(owner.client, teamId)
    expect(await files.removeOrphans()).toBe(1)
    expect((await owner.services.limits.usage(teamId)).storageBytes).toBe(0)
    const { data } = await admin().storage.from(FILES_BUCKET).list(teamId)
    expect(data ?? []).toEqual([])
    expect(await files.removeOrphans()).toBe(0)
  })

  it('takes back the bytes of a leftover object when they are stored again', async () => {
    const owner = await signUp('Readopt')
    extra.push(owner)
    const [own] = await owner.services.teams.list()
    const files = new TeamFiles(owner.client, own!.id)
    const bytes = Uint8Array.of(9, 8, 7)
    const first = await files.put(bytes, 'image/png')
    await owner.client.from('team_files').delete().eq('team_id', own!.id).eq('sha256', first.sha256)
    expect((await owner.services.limits.usage(own!.id)).storageBytes).toBe(3)
    const again = await files.put(bytes, 'image/png')
    expect(again).toMatchObject({ sha256: first.sha256, created: true })
    expect((await owner.services.limits.usage(own!.id)).storageBytes).toBe(3)
    expect(await files.read(first.sha256)).toEqual(bytes)
  })
})
