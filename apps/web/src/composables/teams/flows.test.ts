import { describe, expect, it, vi } from 'vitest'
import { StorageError } from '@certinova/storage'
import type {
  CopyProjectResult,
  InvitePreview,
  InvitesService,
  TeamServices,
} from '@certinova/storage/supabase'
import { createInviteFlow } from './invite-flow.ts'
import { createProjectCopy, progressText } from './project-copy.ts'
import { createTeamAdmin } from './team-admin.ts'

const TOKEN = 'abcdefghijklmnopqrstuvwxyz'
const preview = (status: InvitePreview['status']): InvitePreview => ({
  teamId: 'team-1',
  teamName: 'Riverside',
  role: 'editor',
  expiresAt: Date.now() + 86_400_000,
  status,
})

function invites(over: Partial<InvitesService> = {}): InvitesService {
  return {
    create: vi.fn(),
    listPending: vi.fn(async () => []),
    revoke: vi.fn(async () => true),
    preview: vi.fn(async () => preview('pending')),
    accept: vi.fn(async () => ({ teamId: 'team-1', role: 'editor' as const })),
    ...over,
  }
}

function flow(
  options: {
    token?: string | null
    signedIn?: boolean
    member?: boolean
    service?: InvitesService
  } = {},
) {
  const join = vi.fn(async () => undefined)
  const service = options.service ?? invites()
  const f = createInviteFlow({
    token: options.token === undefined ? TOKEN : options.token,
    signedIn: () => options.signedIn ?? true,
    invites: async () => service,
    isMember: () => options.member ?? false,
    join,
  })
  return { ...f, join, service }
}

describe('invite flow', () => {
  it('asks signed-out people to sign in first, and reports a missing token', async () => {
    const out = flow({ signedIn: false })
    await out.load()
    expect(out.state.value.kind).toBe('signed-out')
    const missing = flow({ token: null })
    await missing.load()
    expect(missing.state.value.kind).toBe('missing')
  })

  it('previews, accepts and opens the team', async () => {
    const f = flow()
    await f.load()
    expect(f.state.value).toMatchObject({ kind: 'open', preview: { teamName: 'Riverside' } })
    await f.accept()
    expect(f.service.accept).toHaveBeenCalledWith(TOKEN)
    expect(f.join).toHaveBeenCalledWith('team-1')
  })

  it('explains expired, revoked and used invites', async () => {
    for (const status of ['expired', 'revoked', 'used'] as const) {
      const f = flow({ service: invites({ preview: vi.fn(async () => preview(status)) }) })
      await f.load()
      expect(f.state.value.kind).toBe('closed')
      expect('message' in f.state.value && f.state.value.message).toMatch(
        status === 'expired' ? /expired/ : status === 'revoked' ? /withdrawn/ : /already used/,
      )
    }
  })

  it('knows when the person is already in the team, before and after accepting', async () => {
    const before = flow({ member: true })
    await before.load()
    expect(before.state.value).toMatchObject({ kind: 'member', teamId: 'team-1' })

    const accept = vi.fn(async () => {
      throw new StorageError('conflict', 'x', { reason: 'already_member' })
    })
    const after = flow({ service: invites({ accept }) })
    await after.load()
    await after.accept()
    expect(after.state.value.kind).toBe('member')
    expect(after.join).not.toHaveBeenCalled()
  })

  it('turns an unknown token into a friendly failure', async () => {
    const service = invites({
      preview: vi.fn(async () => {
        throw new StorageError('not-found', 'x', { reason: 'invite_not_found' })
      }),
    })
    const f = flow({ service })
    await f.load()
    expect(f.state.value).toEqual({
      kind: 'failed',
      message: 'This invite link doesn’t work. Ask for a new one.',
    })
  })
})

describe('project copy', () => {
  const result = {
    project: { id: 'p2' },
    designs: 2,
    lists: 1,
    rows: 10,
    photos: 0,
    assets: 1,
  } as CopyProjectResult

  it('reports progress, then the result', async () => {
    const seen: string[] = []
    const copy = createProjectCopy({
      async copy(_team, onProgress) {
        onProgress({ phase: 'lists', done: 1, total: 4 })
        const state = copy.state.value
        seen.push(state.kind === 'copying' ? progressText(state.progress) : state.kind)
        return result
      },
    })
    await copy.start('team-1')
    expect(seen).toEqual(['Copying recipient lists · 1 of 4'])
    expect(copy.state.value).toMatchObject({ kind: 'done', teamId: 'team-1' })
  })

  it('shows limit errors and lets the person pick again', async () => {
    const copy = createProjectCopy({
      copy: async () => {
        throw new StorageError('limit', 'x', { reason: 'storage_limit' })
      },
    })
    await copy.start('team-1')
    expect(copy.state.value).toEqual({
      kind: 'choose',
      problem: 'The team has used its 200 MB of storage. Delete unused files or photos first.',
    })
  })
})

describe('team admin', () => {
  function services() {
    return {
      members: {
        list: vi.fn(async () => []),
        setRole: vi.fn(async () => ({})),
        remove: vi.fn(async () => undefined),
        leave: vi.fn(async () => undefined),
        transferOwnership: vi.fn(async () => undefined),
      },
      invites: invites({
        create: vi.fn(async () => ({ token: TOKEN, invite: {} as never })),
        listPending: vi.fn(async () => [{ id: 'i1' } as never]),
      }),
      limits: {
        limits: vi.fn(async () => ({
          members: 10,
          storageBytes: 209_715_200,
          recipientRows: 50_000,
          ownedTeams: 3,
        })),
        usage: vi.fn(async () => ({
          teamId: 't',
          members: 2,
          pendingInvites: 1,
          storageBytes: 0,
          recipientRows: 0,
        })),
      },
      teams: { rename: vi.fn(async () => ({})), delete: vi.fn(async () => undefined) },
    } as unknown as TeamServices
  }

  it('loads invites only for managers and returns a new invite token once', async () => {
    const s = services()
    const onTeamChanged = vi.fn(async () => undefined)
    let manages = false
    const admin = createTeamAdmin({
      teamId: 't',
      services: s,
      manages: () => manages,
      onTeamChanged,
    })
    await admin.load()
    expect(admin.invites.value).toEqual([])
    manages = true
    expect(await admin.createInvite('editor')).toBe(TOKEN)
    expect(admin.invites.value).toHaveLength(1)
    expect(admin.usage.value?.pendingInvites).toBe(1)
  })

  it('refreshes the workspace list after role changes, leaving and deleting', async () => {
    const s = services()
    const onTeamChanged = vi.fn(async () => undefined)
    const admin = createTeamAdmin({ teamId: 't', services: s, manages: () => true, onTeamChanged })
    await admin.setRole('u', 'viewer')
    await admin.transfer('u')
    await admin.leave()
    await admin.deleteTeam()
    expect(onTeamChanged).toHaveBeenCalledTimes(4)
    expect(s.members.transferOwnership).toHaveBeenCalledWith('t', 'u')
    expect(s.teams.delete).toHaveBeenCalledWith('t')
  })

  it('passes the last-owner rule through as an error', async () => {
    const s = services()
    ;(s.members.leave as ReturnType<typeof vi.fn>).mockRejectedValue(
      new StorageError('conflict', 'x', { reason: 'last_owner' }),
    )
    const admin = createTeamAdmin({
      teamId: 't',
      services: s,
      manages: () => true,
      onTeamChanged: async () => undefined,
    })
    await expect(admin.leave()).rejects.toMatchObject({ reason: 'last_owner' })
  })
})
