/// <reference types="node" />
import { createSignal, openDeviceDatabase, type Workspace } from '@certinova/storage'
import { openNodeDriver } from '@certinova/storage/node'
import type {
  ConnectionStatus,
  TeamChange,
  TeamMember,
  TeamServices,
} from '@certinova/storage/supabase'
import { vi } from 'vitest'
import { createSession } from '@/database/session.ts'
import { ALICE, fakeAccounts, fakeAuth } from './accounts.ts'
import { openTestDatabase } from './database.ts'

export const member = (
  teamId: string,
  userId: string,
  name: string,
  role: TeamMember['role'],
): TeamMember => ({
  teamId,
  userId,
  role,
  name,
  email: `${name.split(' ')[0]!.toLowerCase()}@example.com`,
  avatarUrl: null,
  joinedAt: 1,
})

/**
 * A device session with one team. The team's content lives in a second in-memory database,
 * and the change feed is driven by hand with `emit`.
 */
export async function openTeamSession(options: { role?: TeamMember['role'] } = {}) {
  const db = await openTestDatabase()
  const teamDriver = openNodeDriver()
  const teamDb = await openDeviceDatabase(teamDriver)
  const created = await teamDb.data.workspaces.create({ name: 'Riverside Institute' })
  const team: Workspace = { ...created, kind: 'team', role: options.role ?? 'editor' }
  const listeners = new Set<(change: TeamChange) => void>()
  const status = createSignal<ConnectionStatus>('online')
  const services = {
    teams: { list: vi.fn(async () => [team]) },
    members: {
      list: vi.fn(async () => [
        member(team.id, ALICE.id, 'Alice Rao', team.role!),
        member(team.id, 'bob', 'Bob Iyer', 'owner'),
      ]),
    },
    changes: {
      status,
      subscribe: vi.fn((_teamId: string, listener: (change: TeamChange) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }),
    },
    directory: {
      list: async () => [team],
      rename: vi.fn(),
      delete: vi.fn(),
      content: () => teamDb.data,
    },
  } as unknown as TeamServices
  const auth = fakeAuth(ALICE)
  const { host, accounts } = fakeAccounts({
    auth,
    services,
    extra: { liveLocks: vi.fn(async () => new Map([['design-1', 'bob']])) },
  })
  await host.start()
  const session = createSession(db, {
    teams: () => (host.user.value ? services.directory : null),
  })
  await session.init()
  return {
    db,
    teamDb,
    team,
    session,
    host,
    accounts,
    auth,
    services,
    status,
    emit: (change: Omit<TeamChange, 'teamId'>) =>
      listeners.forEach((listener) => listener({ teamId: team.id, ...change })),
    listeners,
    async close() {
      await db.close()
      await teamDriver.close()
    },
  }
}
