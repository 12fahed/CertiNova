import { afterEach, describe, expect, it } from 'vitest'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { createSession } from './session.ts'
import { CURRENT_WORKSPACE, DEFAULT_WORKSPACE_NAME } from './settings-keys.ts'

let db: TestDatabase
afterEach(() => db.close())

describe('session', () => {
  it('creates "My workspace" on first run and opens it', async () => {
    db = await openTestDatabase()
    const session = createSession(db)
    await session.init()

    expect(session.workspaces.value.map((w) => w.name)).toEqual([DEFAULT_WORKSPACE_NAME])
    expect(session.workspace.value?.name).toBe(DEFAULT_WORKSPACE_NAME)
  })

  it('reuses the workspace on the next run instead of making another', async () => {
    db = await openTestDatabase()
    await createSession(db).init()
    const again = createSession(db)
    await again.init()
    expect(again.workspaces.value).toHaveLength(1)
  })

  it('reopens the workspace chosen last time', async () => {
    db = await openTestDatabase()
    const second = await db.data.workspaces.create({ name: 'Second' })
    await db.data.workspaces.create({ name: 'Third' })
    const session = createSession(db)
    await session.init()
    await session.selectWorkspace(second.id)

    expect(await db.data.settings.get(CURRENT_WORKSPACE)).toBe(second.id)
    const next = createSession(db)
    await next.init()
    expect(next.workspace.value?.name).toBe('Second')
  })

  it('opens another workspace after deleting the open one, making a new one if none is left', async () => {
    db = await openTestDatabase()
    const session = createSession(db)
    await session.init()
    const first = session.workspaceId.value!

    await session.deleteWorkspace(first)
    expect(session.workspaceId.value).not.toBe(first)
    expect(session.workspace.value?.name).toBe(DEFAULT_WORKSPACE_NAME)
  })

  it('opens an imported backup, as a copy when its IDs exist here', async () => {
    db = await openTestDatabase()
    const session = createSession(db)
    await session.init()
    const original = session.workspace.value!
    await db.data.projects.create({ workspaceId: original.id, name: 'Event' })
    const backup = await db.local.backup.exportWorkspace(original.id)

    const result = await session.importBackup(new Blob([backup as Uint8Array<ArrayBuffer>]))
    expect(result.remapped).toBe(true)
    expect(session.workspaceId.value).toBe(result.workspaceId)
    expect(session.workspace.value?.name).toBe(`${original.name} (imported)`)
    expect(await db.data.projects.list(result.workspaceId)).toHaveLength(1)
  })

  it('asks to keep data only once per device', async () => {
    db = await openTestDatabase()
    const session = createSession(db)
    await session.init()
    session.persisted.value = false

    await session.requestPersistenceOnce()
    session.persisted.value = false
    await session.requestPersistenceOnce()
    expect(db.persistenceRequests).toBe(1)
  })
})
