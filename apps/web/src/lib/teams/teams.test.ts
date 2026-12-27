import { describe, expect, it, vi } from 'vitest'
import type { TeamChange } from '@certinova/storage/supabase'
import { ISSUE_REASON, OFFLINE_REASON, VIEWER_REASON, workspaceAccess } from './access.ts'
import { createChangeBatcher, effectsOf } from './change-batcher.ts'
import { inviteLink, tokenFromHash } from './invite-link.ts'
import { assignableRoles, canManageMember, canTransferTo, inviteRoles } from './roles.ts'

const change = (table: TeamChange['table'], id: string | null = null): TeamChange => ({
  teamId: 't',
  table,
  event: table === '*' ? 'resync' : 'update',
  id,
})

describe('workspaceAccess', () => {
  it('allows everything in a personal workspace', () => {
    const access = workspaceAccess({ kind: 'personal', role: null, offline: true })
    expect(access).toMatchObject({ canEdit: true, canIssue: true, readOnlyReason: null })
  })

  it('makes viewers read-only and lets only owners and admins issue', () => {
    const at = (role: 'owner' | 'admin' | 'editor' | 'viewer') =>
      workspaceAccess({ kind: 'team', role, offline: false })
    expect(at('viewer')).toMatchObject({
      canEdit: false,
      canIssue: false,
      readOnlyReason: VIEWER_REASON,
    })
    expect(at('editor')).toMatchObject({
      canEdit: true,
      canIssue: false,
      issueReason: ISSUE_REASON,
    })
    expect(at('admin')).toMatchObject({ canEdit: true, canIssue: true, canManage: true })
    expect(at('owner')).toMatchObject({ canIssue: true, isOwner: true, issueReason: null })
  })

  it('makes team content read-only while offline, whatever the role', () => {
    const access = workspaceAccess({ kind: 'team', role: 'owner', offline: true })
    expect(access).toMatchObject({
      canEdit: false,
      canIssue: false,
      canManage: false,
      readOnlyReason: OFFLINE_REASON,
    })
  })
})

describe('roles', () => {
  it('lets admins manage editors and viewers, and owners everyone', () => {
    expect(canManageMember('admin', 'editor')).toBe(true)
    expect(canManageMember('admin', 'admin')).toBe(false)
    expect(canManageMember('admin', 'owner')).toBe(false)
    expect(canManageMember('owner', 'admin')).toBe(true)
    expect(canManageMember('editor', 'viewer')).toBe(false)
    expect(assignableRoles('admin', 'viewer')).toEqual(['editor', 'viewer'])
    expect(assignableRoles('admin', 'owner')).toEqual(['owner'])
    expect(assignableRoles('owner', 'editor')).toEqual(['owner', 'admin', 'editor', 'viewer'])
  })

  it('invites within the same rules and hands ownership over only from an owner', () => {
    expect(inviteRoles('owner')).toEqual(['admin', 'editor', 'viewer'])
    expect(inviteRoles('admin')).toEqual(['editor', 'viewer'])
    expect(inviteRoles('editor')).toEqual([])
    expect(canTransferTo('owner', 'admin')).toBe(true)
    expect(canTransferTo('owner', 'owner')).toBe(false)
    expect(canTransferTo('admin', 'editor')).toBe(false)
  })
})

describe('invite links', () => {
  it('keeps the token in the fragment and reads it back', () => {
    const token = 'abcdefghijklmnopqrstuvwx_-12'
    expect(inviteLink('https://app.example', token)).toBe(`https://app.example/invite#${token}`)
    expect(tokenFromHash(`#${token}`)).toBe(token)
    expect(tokenFromHash('#short')).toBeNull()
    expect(tokenFromHash('')).toBeNull()
  })
})

describe('change effects', () => {
  it('maps tables to what must reload', () => {
    expect(effectsOf([change('designs', 'd')])).toEqual({
      content: true,
      workspaces: false,
      members: false,
      locks: false,
      admin: false,
    })
    expect(effectsOf([change('team_members')])).toMatchObject({
      workspaces: true,
      members: true,
      admin: true,
      content: false,
    })
    expect(effectsOf([change('design_locks')])).toMatchObject({ locks: true, content: false })
    expect(effectsOf([change('team_invites')])).toMatchObject({ admin: true, members: false })
    expect(Object.values(effectsOf([change('*')]))).toEqual([true, true, true, true, true])
  })

  it('batches changes until they stop for the delay', () => {
    vi.useFakeTimers()
    const flush = vi.fn()
    const batcher = createChangeBatcher(flush, 300)
    batcher.push(change('designs', 'a'))
    vi.advanceTimersByTime(200)
    batcher.push(change('projects', 'b'))
    vi.advanceTimersByTime(200)
    expect(flush).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(flush).toHaveBeenCalledTimes(1)
    expect(flush.mock.calls[0]![0]).toHaveLength(2)
    batcher.push(change('designs'))
    batcher.dispose()
    vi.advanceTimersByTime(1000)
    expect(flush).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
