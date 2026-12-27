import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DATA_SOURCE_METHODS } from './data-source.ts'
import { StorageError } from './errors.ts'
import { createWorkspaceRouter, type TeamDirectory } from './routing.ts'
import { setup, type TestDatabase } from './testing/setup.ts'
import type { Workspace } from './types.ts'

let local: TestDatabase
let team: TestDatabase
let directory: TeamDirectory & { calls: string[]; fail: StorageError | null }
let signedIn: boolean
let current: string | null

const TEAM: Workspace = {
  id: '0190f000-0000-7000-8000-00000000aaaa',
  name: 'Team',
  createdAt: 1,
  updatedAt: 1,
  kind: 'team',
  role: 'editor',
}

beforeEach(async () => {
  local = await setup()
  // A second SQLite database stands in for the team's Supabase content.
  team = await setup()
  await team.driver.run(
    'INSERT INTO workspaces (id, name, created_at, updated_at) VALUES (?, ?, 1, 1)',
    [TEAM.id, TEAM.name],
  )
  signedIn = true
  current = null
  const calls: string[] = []
  directory = {
    calls,
    fail: null,
    async list() {
      calls.push('list')
      if (directory.fail) throw directory.fail
      return [TEAM]
    },
    async rename(id, name) {
      calls.push(`rename:${id}:${name}`)
      return { ...TEAM, name }
    },
    async delete(id) {
      calls.push(`delete:${id}`)
    },
    content: () => team.data,
  }
})
afterEach(() => {
  local.driver.close()
  team.driver.close()
})

function router() {
  return createWorkspaceRouter({
    local: local.data,
    teams: () => (signedIn ? directory : null),
    current: () => current,
  })
}

describe('createWorkspaceRouter', () => {
  it('has every DataSource method', () => {
    const data = router()
    for (const [name, methods] of Object.entries(DATA_SOURCE_METHODS)) {
      const repository = data[name as keyof typeof DATA_SOURCE_METHODS] as unknown as Record<
        string,
        unknown
      >
      for (const method of methods)
        expect(typeof repository[method], `${name}.${method}`).toBe('function')
    }
  })

  it('lists personal workspaces and the user’s teams', async () => {
    const data = router()
    const personal = await data.workspaces.create({ name: 'Mine' })
    expect(personal.kind).toBe('personal')
    expect((await data.workspaces.list()).map((w) => [w.name, w.kind, w.role])).toEqual([
      ['Mine', 'personal', undefined],
      ['Team', 'team', 'editor'],
    ])
    expect(data.kindOf(TEAM.id)).toBe('team')
    expect(data.kindOf(personal.id)).toBe('personal')
    expect(await data.workspaces.get(TEAM.id)).toEqual(TEAM)

    signedIn = false
    expect((await data.workspaces.list()).map((w) => w.name)).toEqual(['Mine'])
    expect(data.kindOf(TEAM.id)).toBe('personal')
  })

  it('keeps showing known teams while offline', async () => {
    const data = router()
    await data.workspaces.list()
    directory.fail = new StorageError('offline', 'x')
    expect((await data.workspaces.list()).map((w) => w.id)).toContain(TEAM.id)
    directory.fail = new StorageError('forbidden', 'x')
    await expect(data.workspaces.list()).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('routes by the workspace an argument names', async () => {
    const data = router()
    const mine = await data.workspaces.create({ name: 'Mine' })
    await data.workspaces.list()
    const teamProject = await data.projects.create({ workspaceId: TEAM.id, name: 'Shared' })
    const ownProject = await data.projects.create({ workspaceId: mine.id, name: 'Own' })
    expect((await team.data.projects.list(TEAM.id)).map((p) => p.id)).toEqual([teamProject.id])
    expect((await local.data.projects.list(mine.id)).map((p) => p.id)).toEqual([ownProject.id])
    expect(await data.folders.list(TEAM.id)).toEqual([])

    await data.settings.set('app.theme', 'dark')
    await data.settings.set('team.theme', 'light', TEAM.id)
    expect(await local.data.settings.get('app.theme')).toBe('dark')
    expect(await team.data.settings.get('team.theme', TEAM.id)).toBe('light')
    expect(await data.settings.get('team.theme', TEAM.id)).toBe('light')
    expect(await data.settings.get('team.theme')).toBeNull()
  })

  it('routes calls by entity ID to the current workspace', async () => {
    const data = router()
    const mine = await data.workspaces.create({ name: 'Mine' })
    await data.workspaces.list()
    const shared = await data.projects.create({ workspaceId: TEAM.id, name: 'Shared' })

    current = TEAM.id
    expect((await data.projects.get(shared.id))?.name).toBe('Shared')
    const design = await data.designs.create({ projectId: shared.id, name: 'D', document: {} })
    expect(await team.data.designs.get(design.id)).not.toBeNull()

    current = mine.id
    expect(await data.projects.get(shared.id)).toBeNull()
    expect(data.content(TEAM.id)).toBe(team.data)
    expect(data.content(mine.id)).toBe(local.data)
  })

  it('renames and deletes teams through the directory', async () => {
    const data = router()
    await data.workspaces.list()
    expect((await data.workspaces.rename(TEAM.id, 'New')).name).toBe('New')
    await data.workspaces.delete(TEAM.id)
    expect(directory.calls).toEqual(['list', `rename:${TEAM.id}:New`, `delete:${TEAM.id}`])
    expect(data.kindOf(TEAM.id)).toBe('personal')
  })

  it('asks to sign in for a team after signing out', async () => {
    const data = router()
    await data.workspaces.list()
    signedIn = false
    current = TEAM.id
    await expect(data.projects.get('x')).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(await data.outbox.count()).toBe(0)
  })
})
