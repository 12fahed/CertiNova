import {
  inject,
  onScopeDispose,
  toValue,
  type App,
  type InjectionKey,
  type MaybeRefOrGetter,
} from 'vue'
import type { LeaveBlocker, LeaveGuard } from '@/lib/leave-guard.ts'

const key: InjectionKey<LeaveGuard> = Symbol('leave-guard')

export function leaveGuardPlugin(guard: LeaveGuard) {
  return {
    install(app: App): void {
      app.provide(key, guard)
    },
  }
}

export function injectLeaveGuard(): LeaveGuard {
  const guard = inject(key, null)
  if (!guard) throw new Error('The leave guard plugin is not installed')
  return guard
}

export interface LeaveGuardOptions {
  /** True while the screen has unsaved changes. */
  dirty?: MaybeRefOrGetter<boolean>
  /** True while a batch is being drawn. Leaving cancels it. */
  running?: MaybeRefOrGetter<boolean>
  /** Extra line for the confirm, e.g. progress. */
  detail?: MaybeRefOrGetter<string | undefined>
  /** Called after the user confirms leaving a running batch. */
  onCancelBatch?: () => void | Promise<void>
  /** Saved work that still has problems: the sentence the confirm shows, or undefined. */
  problems?: MaybeRefOrGetter<string | null | undefined>
}

/** A focus screen declares what leaving would lose. Cleared when the screen unmounts. */
export function useLeaveGuard(options: LeaveGuardOptions): void {
  const guard = injectLeaveGuard()
  const unregister = guard.register((): LeaveBlocker | null => {
    const detail = toValue(options.detail)
    const extra = detail ? { detail } : {}
    if (toValue(options.running)) {
      return options.onCancelBatch
        ? { kind: 'batch', ...extra, onLeave: options.onCancelBatch }
        : { kind: 'batch', ...extra }
    }
    if (toValue(options.dirty)) return { kind: 'unsaved', ...extra }
    const problems = toValue(options.problems)
    if (problems) return { kind: 'problems', detail: problems }
    return null
  })
  onScopeDispose(unregister)
}
