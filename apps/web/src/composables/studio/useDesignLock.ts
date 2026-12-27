import {
  computed,
  inject,
  onScopeDispose,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
} from 'vue'
import { createDesignLock, type DesignLock } from '@/lib/teams/design-lock.ts'
import { hasCode } from '@/lib/errors.ts'
import type { DesignSession } from '@/lib/studio/design-session.ts'
import { useAccounts } from '../accounts/useAccounts.ts'
import { useTeamWorkspace } from '../teams/useTeamWorkspace.ts'

export interface StudioLock extends DesignLock {
  /** "Meera Kapoor" while a teammate holds the lock. */
  readonly holderName: ComputedRef<string>
  /** Connects the studio's design session, once it exists. */
  bind(session: DesignSession): void
}

const key: InjectionKey<StudioLock> = Symbol('studio-lock')

/** Personal designs: always editable, nothing to hold. */
function noLock(): StudioLock {
  const nothing = async () => undefined
  return {
    status: ref('off'),
    holder: ref(null),
    busy: ref(false),
    problem: shallowRef(null),
    canEdit: computed(() => true),
    canTakeOver: computed(() => false),
    holderName: computed(() => ''),
    start: nothing,
    retry: nothing,
    takeOver: nothing,
    lose: () => undefined,
    regain: nothing,
    stop: nothing,
    bind: () => undefined,
  }
}

/**
 * The design lock while a team design is open: takes it, keeps it, follows lock changes, and
 * releases it on leave. The studio is made after the lock, so its session comes via `bind`.
 */
export function useDesignLock(designId: string): StudioLock {
  const team = useTeamWorkspace()
  const accounts = useAccounts()?.accounts.value ?? null
  if (!team?.team.value || !accounts) return noLock()

  const access = team.access
  let bound: DesignSession | null = null
  const session = (): DesignSession => {
    if (!bound) throw new Error('The design lock has no session yet')
    return bound
  }
  const lock = createDesignLock({
    keep: (options) => accounts.keepLock(designId, options),
    breakLock: () => accounts.services.locks.break(designId),
    mayEdit: () => access.value.role !== 'viewer',
    online: () => !team.offline.value,
    mayBreak: () => access.value.role === 'owner' || access.value.role === 'admin',
    reload: () => session().reload(),
  })
  const stops: (() => void)[] = []
  const studioLock: StudioLock = {
    ...lock,
    holderName: computed(() => (lock.holder.value ? team.memberName(lock.holder.value) : '')),
    bind(target) {
      bound = target
      // Autosave refused: someone else holds the lock now.
      stops.push(
        watch(target.saveError, (error) => {
          if (hasCode(error, 'locked') || hasCode(error, 'design-lock-lost')) lock.lose(error)
        }),
      )
    },
  }

  // Taken over: stop editing now, not at the next renew.
  const teamId = team.team.value.id
  const checkTaken = async () => {
    const holder = (await accounts.liveLocks(teamId).catch(() => null))?.get(designId)
    if (holder && holder !== team.userId.value) lock.lose({ detail: holder })
  }

  // A teammate's lock changed, or their saved edit arrived while this view is read-only.
  const stopChanges = team.onChanges((changes, effects) => {
    if (effects.locks && lock.status.value === 'other') void lock.retry()
    if (effects.locks && lock.status.value === 'held') void checkTaken()
    if (lock.status.value === 'held' || lock.status.value === 'lost') return
    if (changes.some((c) => c.table === '*' || (c.table === 'designs' && c.id === designId))) {
      void session().reload()
    }
  })
  // Back online: try again.
  const stopOnline = watch(
    () => team.offline.value,
    (offline) => {
      if (!offline && lock.status.value === 'offline') void lock.retry()
    },
  )

  const release = () => void lock.stop()
  window.addEventListener('pagehide', release)
  onScopeDispose(() => {
    stopChanges()
    stopOnline()
    stops.forEach((stop) => stop())
    window.removeEventListener('pagehide', release)
    // Save what is pending first, then let teammates in.
    void (bound?.flush() ?? Promise.resolve(true)).finally(() => lock.stop())
  })

  return studioLock
}

export function provideStudioLock(lock: StudioLock): void {
  provide(key, lock)
}

/** Null outside the studio. */
export function useStudioLock(): StudioLock | null {
  return inject(key, null)
}
