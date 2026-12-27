import { describe, expect, it, vi } from 'vitest'
import { CHANGE_TABLES, createChangeFeed, toTeamChange, type TeamChange } from './changes.ts'
import type { TeamClient } from './client.ts'

type Listener = (payload: unknown) => void
type StatusListener = (status: string) => void

interface FakeChannel {
  name: string
  bindings: { filter: Record<string, string>; listener: Listener }[]
  status: StatusListener | undefined
}

function fakeClient() {
  const channels: FakeChannel[] = []
  const client = {
    channel(name: string) {
      const channel: FakeChannel = { name, bindings: [], status: undefined }
      channels.push(channel)
      const api = {
        on(_type: string, filter: Record<string, string>, listener: Listener) {
          channel.bindings.push({ filter, listener })
          return api
        },
        subscribe(callback: StatusListener) {
          channel.status = callback
          return api
        },
      }
      return api
    },
    removeChannel: vi.fn(async () => 'ok'),
  }
  return { client: client as unknown as TeamClient, channels }
}

describe('toTeamChange', () => {
  it('keeps the team’s rows and drops other teams’', () => {
    const row = (team: string) => ({ id: 'f', team_id: team })
    expect(
      toTeamChange('t', { eventType: 'INSERT', table: 'folders', new: row('t'), old: {} }),
    ).toEqual({ teamId: 't', table: 'folders', event: 'insert', id: 'f' })
    expect(
      toTeamChange('t', { eventType: 'UPDATE', table: 'folders', new: row('u'), old: {} }),
    ).toBeNull()
    expect(
      toTeamChange('t', { eventType: 'UPDATE', table: 'teams', new: { id: 't' }, old: {} }),
    ).toMatchObject({ table: 'teams', id: 't' })
    expect(
      toTeamChange('t', {
        eventType: 'DELETE',
        table: 'design_locks',
        new: {},
        old: { design_id: 'd' },
      }),
    ).toEqual({ teamId: 't', table: 'design_locks', event: 'delete', id: 'd' })
  })
})

describe('createChangeFeed', () => {
  it('filters every table by team and adds unfiltered deletes where the key lacks the team', () => {
    const { client, channels } = fakeClient()
    createChangeFeed(client, { events: null }).subscribe('t', () => {})
    const filters = channels[0]!.bindings.map((b) => b.filter)
    expect(filters.filter((f) => f['event'] === '*')).toHaveLength(CHANGE_TABLES.length)
    expect(filters.find((f) => f['table'] === 'teams')?.['filter']).toBe('id=eq.t')
    expect(filters.find((f) => f['table'] === 'folders')?.['filter']).toBe('team_id=eq.t')
    const deletes = filters.filter((f) => f['event'] === 'DELETE').map((f) => f['table'])
    expect(deletes).toContain('folders')
    expect(deletes).not.toContain('settings')
    expect(deletes).not.toContain('team_members')
  })

  it('reports the connection and asks for a resync after a drop', () => {
    const { client, channels } = fakeClient()
    const feed = createChangeFeed(client, { events: null })
    const statuses: string[] = []
    feed.status.subscribe((s) => statuses.push(s))
    const changes: TeamChange[] = []
    const stop = feed.subscribe('t', (c) => changes.push(c))
    const channel = channels[0]!
    expect(feed.status.value).toBe('connecting')
    channel.status!('SUBSCRIBED')
    expect(feed.status.value).toBe('online')
    channel.bindings[0]!.listener({
      eventType: 'INSERT',
      table: 'teams',
      new: { id: 't' },
      old: {},
    })
    channel.status!('CHANNEL_ERROR')
    expect(feed.status.value).toBe('offline')
    channel.status!('SUBSCRIBED')
    expect(changes.map((c) => c.event)).toEqual(['insert', 'resync'])
    stop()
    expect(client.removeChannel).toHaveBeenCalled()
    expect(statuses).toEqual(['connecting', 'online', 'offline', 'online'])
  })

  it('goes offline with the browser', () => {
    const { client, channels } = fakeClient()
    const events = new EventTarget()
    const feed = createChangeFeed(client, { events })
    feed.subscribe('t', () => {})
    channels[0]!.status!('SUBSCRIBED')
    events.dispatchEvent(new Event('offline'))
    expect(feed.status.value).toBe('offline')
    events.dispatchEvent(new Event('online'))
    expect(feed.status.value).toBe('online')
  })
})
