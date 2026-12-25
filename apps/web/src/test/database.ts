/// <reference types="node" />
import { createApp, effectScope } from 'vue'
import { openDeviceDatabase } from '@certinova/storage'
import { openNodeDriver } from '@certinova/storage/node'
import { contentsKey, createWorkspaceContents } from '@/database/contents.ts'
import { createSession, sessionKey, type SessionDatabase } from '@/database/session.ts'

export interface TestDatabase extends SessionDatabase {
  /** How often the app asked the browser to keep the data. */
  persistenceRequests: number
  close(): Promise<void>
}

/** An in-memory device database on `node:sqlite`, shaped like an open browser database. */
export async function openTestDatabase(): Promise<TestDatabase> {
  const driver = openNodeDriver()
  const { data, local } = await openDeviceDatabase(driver)
  const db: TestDatabase = {
    data,
    local,
    persisted: false,
    persistenceRequests: 0,
    async requestPersistence() {
      db.persistenceRequests++
      return true
    },
    storageEstimate: async () => ({ usage: 1000, quota: 1_000_000 }),
    close: () => driver.close(),
  }
  return db
}

/** A ready session over a fresh database, plus a way to run composables inside it. */
export async function openTestSession() {
  const db = await openTestDatabase()
  const session = createSession(db)
  await session.init()
  const scope = effectScope()
  const contents = scope.run(() => createWorkspaceContents(session))!
  const app = createApp({ render: () => null })
  app.provide(sessionKey, session).provide(contentsKey, contents)

  return {
    db,
    session,
    contents,
    /** Runs a composable with the session and contents provided. */
    use: <T>(composable: () => T): T => scope.run(() => app.runWithContext(composable))!,
    async close() {
      scope.stop()
      await db.close()
    },
  }
}
