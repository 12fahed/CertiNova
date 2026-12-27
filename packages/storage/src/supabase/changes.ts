import { createSignal, type Signal } from '../signal.ts'
import type { TeamClient } from './client.ts'

/** The tables in the `supabase_realtime` publication. Row tables are left out on purpose. */
export const CHANGE_TABLES = [
  'teams',
  'team_members',
  'team_invites',
  'team_usage',
  'folders',
  'projects',
  'designs',
  'design_versions',
  'design_locks',
  'assets',
  'recipient_lists',
  'recipient_photos',
  'batches',
  'settings',
] as const

export type ChangeTable = (typeof CHANGE_TABLES)[number]

// A delete event carries only the primary key, and filters match only what the event carries.
// These tables have the team in their key; the others need an unfiltered delete binding.
const TEAM_IN_KEY: ReadonlySet<ChangeTable> = new Set([
  'teams',
  'team_members',
  'team_usage',
  'settings',
])

export type ConnectionStatus = 'online' | 'connecting' | 'offline'

export interface TeamChange {
  teamId: string
  /** `*` with `resync`: the connection came back, so changes may have been missed. */
  table: ChangeTable | '*'
  event: 'insert' | 'update' | 'delete' | 'resync'
  /** The row's `id` when it has one. */
  id: string | null
}

export interface ChangeFeed {
  /**
   * Table-level invalidation for one team. Deletes carry only the primary key, so for tables
   * keyed by `id` they cannot be filtered by team: such a delete may belong to another team.
   */
  subscribe(teamId: string, onChange: (change: TeamChange) => void): () => void
  /** `offline` when a channel failed or the browser went offline. `online` with no channels. */
  readonly status: Signal<ConnectionStatus>
}

type ChannelState = 'connecting' | 'online' | 'offline'

interface Payload {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  table: string
  new: Record<string, unknown>
  old: Record<string, unknown>
}

export interface ChangeFeedOptions {
  /** Where to listen for `online` and `offline`. Default `globalThis` when it has listeners. */
  events?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | null
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

/** Turns a postgres_changes payload into a change for `teamId`, or null when it is another team's. */
export function toTeamChange(teamId: string, payload: Payload): TeamChange | null {
  const row = payload.eventType === 'DELETE' ? payload.old : payload.new
  const rowTeam = payload.table === 'teams' ? text(row['id']) : text(row['team_id'])
  if (rowTeam !== null && rowTeam !== teamId) return null
  return {
    teamId,
    table: payload.table as ChangeTable,
    event: payload.eventType.toLowerCase() as TeamChange['event'],
    id: text(row['id']) ?? text(row['design_id']),
  }
}

export function createChangeFeed(client: TeamClient, options: ChangeFeedOptions = {}): ChangeFeed {
  const status = createSignal<ConnectionStatus>('online')
  const channels = new Map<number, ChannelState>()
  let browserOffline = false
  let nextId = 1

  const events =
    options.events === undefined
      ? typeof globalThis.addEventListener === 'function'
        ? globalThis
        : null
      : options.events

  const update = (): void => {
    const states = [...channels.values()]
    if (browserOffline || states.includes('offline')) status.set('offline')
    else if (states.includes('connecting')) status.set('connecting')
    else status.set('online')
  }
  const goOffline = (): void => {
    browserOffline = true
    update()
  }
  const goOnline = (): void => {
    browserOffline = false
    update()
  }
  if (events) {
    events.addEventListener('offline', goOffline)
    events.addEventListener('online', goOnline)
  }

  return {
    status,
    subscribe(teamId, onChange) {
      const key = nextId++
      let joined = false
      let missed = false
      channels.set(key, 'connecting')
      update()

      const forward = (payload: unknown) => {
        const change = toTeamChange(teamId, payload as Payload)
        if (change) onChange(change)
      }
      let channel = client.channel(`team:${teamId}:${key}`)
      for (const table of CHANGE_TABLES) {
        const filter = table === 'teams' ? `id=eq.${teamId}` : `team_id=eq.${teamId}`
        channel = channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table, filter },
          forward,
        )
        if (!TEAM_IN_KEY.has(table)) {
          channel = channel.on(
            'postgres_changes',
            { event: 'DELETE', schema: 'public', table },
            forward,
          )
        }
      }
      channel.subscribe((state) => {
        if (!channels.has(key)) return
        if (state === 'SUBSCRIBED') {
          channels.set(key, 'online')
          if (joined && missed) onChange({ teamId, table: '*', event: 'resync', id: null })
          joined = true
          missed = false
        } else {
          channels.set(key, 'offline')
          missed = true
        }
        update()
      })

      return () => {
        channels.delete(key)
        update()
        void client.removeChannel(channel)
      }
    },
  }
}
