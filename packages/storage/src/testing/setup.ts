import type { LocalServicesOptions } from '../local/index.ts'
import { openNodeDriver } from '../node/driver.ts'
import { openDeviceDatabase } from '../open.ts'

export const DAY = 24 * 60 * 60 * 1000
export const START = Date.UTC(2026, 0, 1)

/** An in-memory device database with a clock that tests move by hand. */
export async function setup(options: Omit<LocalServicesOptions, 'now'> = {}) {
  let time = START
  const clock = {
    now: () => time,
    advance: (ms: number) => {
      time += ms
    },
  }
  const driver = openNodeDriver()
  const device = await openDeviceDatabase(driver, { ...options, now: clock.now })
  return { driver, clock, ...device }
}

export type TestDatabase = Awaited<ReturnType<typeof setup>>

/** A workspace with one project and one design. */
export async function seed(db: TestDatabase, name = 'Main') {
  const workspace = await db.data.workspaces.create({ name })
  const project = await db.data.projects.create({ workspaceId: workspace.id, name: 'Event' })
  const design = await db.data.designs.create({
    projectId: project.id,
    name: 'Certificate',
    document: { width: 800, layers: [] },
  })
  return { workspace, project, design }
}
