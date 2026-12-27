import { afterEach } from 'vitest'
import { describeContentContract } from '../testing/content-contract.ts'
import { setup, type TestDatabase } from '../testing/setup.ts'

const open: TestDatabase[] = []
afterEach(() => {
  for (const db of open.splice(0)) db.driver.close()
})

describeContentContract('SQLite', async () => {
  const db = await setup()
  open.push(db)
  const workspace = await db.data.workspaces.create({ name: 'Contract' })
  return { content: db.data, workspaceId: workspace.id }
})
