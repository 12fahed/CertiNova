import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { StorageError } from '@certinova/storage'
import { openTeamSession } from '@/test/teams.ts'
import { followSignIn } from './useAuthWorkspaces.ts'
import { createTeamWorkspace } from './useTeamWorkspace.ts'

let cleanup: (() => Promise<void>) | null = null
afterEach(async () => {
  await cleanup?.()
  cleanup = null
})

async function setup(role?: 'owner' | 'editor' | 'viewer') {
  const env = await openTeamSession(role ? { role } : {})
  const scope = effectScope()
  const workspace = scope.run(() =>
    createTeamWorkspace(env.session, env.host, { debounceMs: 20, probeMs: 30 }),
  )!
  const sync = scope.run(() => followSignIn(env.session, env.host))!
  sync.start()
  cleanup = async () => {
    workspace.dispose()
    scope.stop()
    await env.close()
  }
  return { ...env, workspace }
}

describe('session with team workspaces', () => {
  it('lists personal workspaces and teams, and routes team content to the team', async () => {
    const { session, team, teamDb, db } = await setup()
    expect(session.workspaces.value.map((w) => w.kind)).toEqual(['personal', 'team'])
    await session.selectWorkspace(team.id)
    expect(session.kind.value).toBe('team')
    await session.db.data.projects.create({ workspaceId: team.id, name: 'Team project' })
    expect((await teamDb.data.projects.list(team.id)).map((p) => p.name)).toEqual(['Team project'])
    expect(await db.data.projects.list(team.id)).toEqual([])
  })

  it('leaves the team for a personal workspace when the user signs out', async () => {
    const { session, team, auth, workspace } = await setup()
    await session.selectWorkspace(team.id)
    expect(workspace.team.value?.id).toBe(team.id)
    auth.user.set(null)
    // Team data is gone at once, before the list refreshes.
    expect(workspace.team.value).toBeNull()
    await vi.waitFor(() => expect(session.kind.value).toBe('personal'))
    await vi.waitFor(() =>
      expect(session.workspaces.value.map((w) => w.kind)).toEqual(['personal']),
    )
  })
})

describe('createTeamWorkspace', () => {
  it('subscribes to the open team and reloads queries after a burst of changes', async () => {
    const { session, team, services, emit, workspace } = await setup()
    expect(services.changes.subscribe).not.toHaveBeenCalled()
    await session.selectWorkspace(team.id)
    await vi.waitFor(() => expect(services.changes.subscribe).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(workspace.members.value).toHaveLength(2))
    expect(workspace.memberName('bob')).toBe('Bob Iyer')
    expect(workspace.locks.value.get('design-1')).toBe('bob')

    const before = session.revision.value
    const heard = vi.fn()
    workspace.onChanges(heard)
    emit({ table: 'designs', event: 'update', id: 'd1' })
    emit({ table: 'projects', event: 'insert', id: 'p1' })
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1))
    expect(heard.mock.calls[0]![0]).toHaveLength(2)
    expect(session.revision.value).toBe(before + 1)

    // A resync after a reconnect reloads everything.
    emit({ table: '*', event: 'resync', id: null })
    await vi.waitFor(() => expect(session.revision.value).toBe(before + 2))
    await vi.waitFor(() => expect(services.members.list).toHaveBeenCalledTimes(2))
  })

  it('stops listening when a personal workspace opens', async () => {
    const { session, team, listeners } = await setup()
    await session.selectWorkspace(team.id)
    await vi.waitFor(() => expect(listeners.size).toBe(1))
    await session.selectPersonal()
    await vi.waitFor(() => expect(listeners.size).toBe(0))
  })

  it('goes offline from the change feed status, and from a failed call until the server answers', async () => {
    const { session, team, status, services, workspace } = await setup('owner')
    await session.selectWorkspace(team.id)
    expect(workspace.offline.value).toBe(false)
    expect(workspace.access.value.canEdit).toBe(true)

    status.set('offline')
    expect(workspace.offline.value).toBe(true)
    expect(workspace.access.value.canEdit).toBe(false)
    status.set('online')
    expect(workspace.offline.value).toBe(false)

    // A blocked server: calls fail with `offline` while the socket still looks fine.
    const list = services.teams.list as ReturnType<typeof vi.fn>
    list.mockRejectedValue(new StorageError('offline', 'down'))
    const content = session.db.data
    vi.spyOn(services.directory, 'content').mockReturnValue({
      ...(services.directory.content(team.id) as object),
      projects: {
        ...services.directory.content(team.id).projects,
        list: () => Promise.reject(new StorageError('offline', 'down')),
      },
    } as never)
    await expect(content.projects.list(team.id)).rejects.toThrow()
    expect(workspace.offline.value).toBe(true)
    list.mockResolvedValue([team])
    await vi.waitFor(() => expect(workspace.offline.value).toBe(false))
  })

  it('gives viewers read-only access', async () => {
    const { session, team, workspace } = await setup('viewer')
    await session.selectWorkspace(team.id)
    expect(workspace.access.value).toMatchObject({ canEdit: false, canIssue: false })
  })
})
