import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { openTestSession } from '@/test/database.ts'
import { useWorkspaceHome } from './useWorkspaceHome.ts'

let close: () => Promise<void>
afterEach(() => close())

async function setup() {
  const env = await openTestSession()
  close = env.close
  const { data } = env.db
  const workspaceId = env.session.workspaceId.value!
  const events = await data.folders.create({ workspaceId, name: 'Events' })
  await data.projects.create({ workspaceId, name: 'Gala night', folderId: events.id })
  await data.projects.create({ workspaceId, name: 'Hackathon', folderId: null })
  const other = await data.workspaces.create({ name: 'Other' })
  await data.projects.create({ workspaceId: other.id, name: 'Gala elsewhere' })
  env.session.invalidate()
  await vi.waitFor(() => expect(env.contents.projects.value).toHaveLength(2))
  return { ...env, events, other }
}

describe('useWorkspaceHome', () => {
  it('lists every project at the top level and only the folder contents inside one', async () => {
    const { use, events } = await setup()
    const folderId = ref<string | null>(null)
    const home = use(() => useWorkspaceHome(folderId))

    expect(home.projects.value.map((p) => p.name).sort()).toEqual(['Gala night', 'Hackathon'])
    expect(home.folders.value).toMatchObject([{ name: 'Events', projectCount: 1 }])

    folderId.value = events.id
    expect(home.projects.value.map((p) => p.name)).toEqual(['Gala night'])
    expect(home.crumbs.value.map((c) => c.name)).toEqual(['Projects', 'Events'])
  })

  it('searches project names in the open workspace only', async () => {
    const { use } = await setup()
    const home = use(() => useWorkspaceHome(null))

    home.search.value = 'gala'
    expect(home.projects.value.map((p) => p.name)).toEqual(['Gala night'])
    home.search.value = 'nothing like this'
    expect(home.projects.value).toEqual([])
  })

  it('follows a workspace switch and reports unknown folders', async () => {
    const { use, session, other } = await setup()
    const home = use(() => useWorkspaceHome('missing'))
    await vi.waitFor(() => expect(home.notFound.value).toBe(true))

    const top = use(() => useWorkspaceHome(null))
    await session.selectWorkspace(other.id)
    await vi.waitFor(() =>
      expect(top.projects.value.map((p) => p.name)).toEqual(['Gala elsewhere']),
    )
  })
})
