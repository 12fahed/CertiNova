import { afterEach, describe, expect, it, vi } from 'vitest'
import { openTestSession } from '@/test/database.ts'
import { createWorkspaceActions } from './actions.ts'

let close: () => Promise<void>
afterEach(() => close())

async function setup() {
  const env = await openTestSession()
  close = env.close
  return { ...env, actions: createWorkspaceActions(env.session) }
}

describe('workspace actions', () => {
  it('creates, renames and deletes a project in the open workspace', async () => {
    const { session, contents, actions } = await setup()
    const project = await actions.createProject({ name: '  Spring awards ', folderId: null })
    expect(project.workspaceId).toBe(session.workspaceId.value)
    expect(project.name).toBe('Spring awards')
    await vi.waitFor(() =>
      expect(contents.projects.value.map((p) => p.name)).toEqual(['Spring awards']),
    )

    await actions.renameProject(project.id, 'Summer awards')
    await vi.waitFor(() => expect(contents.projects.value[0]?.name).toBe('Summer awards'))

    await actions.deleteProject(project.id)
    await vi.waitFor(() => expect(contents.projects.value).toEqual([]))
  })

  it('deletes a folder with its subfolders and projects', async () => {
    const { session, contents, actions } = await setup()
    const outer = await actions.createFolder({ name: 'Events', parentId: null })
    const inner = await actions.createFolder({ name: '2026', parentId: outer.id })
    await actions.createProject({ name: 'Gala', folderId: inner.id })
    await actions.createProject({ name: 'Loose', folderId: null })
    await actions.renameFolder(outer.id, 'All events')
    expect((await session.db.data.folders.get(outer.id))?.name).toBe('All events')

    await actions.deleteFolder(outer.id)
    await vi.waitFor(() => {
      expect(contents.folders.value).toEqual([])
      expect(contents.projects.value.map((p) => p.name)).toEqual(['Loose'])
    })
  })

  it('rejects an empty name without writing', async () => {
    const { session, actions } = await setup()
    await expect(actions.createProject({ name: '   ', folderId: null })).rejects.toMatchObject({
      code: 'invalid',
    })
    expect(await session.db.data.projects.list(session.workspaceId.value!)).toEqual([])
  })

  it('asks to keep the data after the first thing is created', async () => {
    const { db, actions } = await setup()
    await actions.createFolder({ name: 'One', parentId: null })
    await actions.createFolder({ name: 'Two', parentId: null })
    await vi.waitFor(() => expect(db.persistenceRequests).toBe(1))
  })
})
