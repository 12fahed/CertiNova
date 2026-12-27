import type { ChangeTable, TeamChange } from '@certinova/storage/supabase'

/** What a batch of changes asks the app to reload. */
export interface ChangeEffects {
  /** Projects, designs, lists, batches: the open queries. */
  content: boolean
  /** The team list and roles. */
  workspaces: boolean
  members: boolean
  locks: boolean
  /** Invites and usage, for the members page. */
  admin: boolean
}

const CONTENT: ReadonlySet<ChangeTable> = new Set([
  'folders',
  'projects',
  'designs',
  'design_versions',
  'assets',
  'recipient_lists',
  'recipient_photos',
  'batches',
  'settings',
])

export function effectsOf(changes: readonly TeamChange[]): ChangeEffects {
  const effects: ChangeEffects = {
    content: false,
    workspaces: false,
    members: false,
    locks: false,
    admin: false,
  }
  for (const { table } of changes) {
    if (table === '*')
      return { content: true, workspaces: true, members: true, locks: true, admin: true }
    if (CONTENT.has(table)) effects.content = true
    else if (table === 'teams') effects.workspaces = true
    else if (table === 'team_members') {
      effects.workspaces = true
      effects.members = true
      effects.admin = true
    } else if (table === 'team_invites' || table === 'team_usage') effects.admin = true
    else if (table === 'design_locks') effects.locks = true
  }
  return effects
}

export interface ChangeBatcher {
  push(change: TeamChange): void
  dispose(): void
}

/** Collects changes for `delay` ms after the last one, then hands them over together. */
export function createChangeBatcher(
  flush: (changes: TeamChange[]) => void,
  delay = 300,
): ChangeBatcher {
  let pending: TeamChange[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    push(change) {
      pending.push(change)
      clearTimeout(timer)
      timer = setTimeout(() => {
        const batch = pending
        pending = []
        flush(batch)
      }, delay)
    },
    dispose() {
      clearTimeout(timer)
      pending = []
    },
  }
}
