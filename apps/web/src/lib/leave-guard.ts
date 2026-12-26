import { shallowRef, type ShallowRef } from 'vue'
import type { Router } from 'vue-router'

/**
 * Why leaving the current screen needs a confirm. A running batch outranks unsaved changes,
 * which outrank saved work that still has problems (a recipient list that cannot be issued).
 */
export type LeaveKind = 'problems' | 'unsaved' | 'batch'

export interface LeaveBlocker {
  kind: LeaveKind
  /** Optional extra line, e.g. "186 of 310 certificates are drawn." */
  detail?: string
  /** Runs after the user confirms, before the route changes (e.g. cancel the batch). */
  onLeave?: () => void | Promise<void>
}

export type BlockerSource = () => LeaveBlocker | null

export interface LeavePrompt {
  blocker: LeaveBlocker
  resolve: (leave: boolean) => void
}

export interface LeaveGuard {
  /** The open confirm, if any. The dialog renders from this. */
  readonly prompt: ShallowRef<LeavePrompt | null>
  /** Registers a source; returns its unregister function. */
  register(source: BlockerSource): () => void
  current(): LeaveBlocker | null
  /** Asks the user. Resolves true when they choose to leave. */
  confirm(blocker: LeaveBlocker): Promise<boolean>
  answer(leave: boolean): void
}

const rank: Record<LeaveKind, number> = { problems: 0, unsaved: 1, batch: 2 }

export function createLeaveGuard(): LeaveGuard {
  const sources = new Set<BlockerSource>()
  const prompt = shallowRef<LeavePrompt | null>(null)

  const current = (): LeaveBlocker | null => {
    let top: LeaveBlocker | null = null
    for (const source of sources) {
      const blocker = source()
      if (blocker && (!top || rank[blocker.kind] > rank[top.kind])) top = blocker
    }
    return top
  }

  const answer = (leave: boolean): void => {
    const open = prompt.value
    prompt.value = null
    open?.resolve(leave)
  }

  return {
    prompt,
    current,
    answer,
    register(source) {
      sources.add(source)
      return () => {
        sources.delete(source)
      }
    },
    confirm(blocker) {
      // A second navigation while the dialog is open replaces the first one's question.
      answer(false)
      return new Promise<boolean>((resolve) => {
        prompt.value = { blocker, resolve }
      })
    },
  }
}

/** Asks before any path change while a blocker is active, and before closing the tab. */
export function attachLeaveGuard(router: Router, guard: LeaveGuard): () => void {
  const removeHook = router.beforeEach(async (to, from) => {
    if (to.path === from.path) return true
    const blocker = guard.current()
    if (!blocker) return true
    const leave = await guard.confirm(blocker)
    if (!leave) return false
    await blocker.onLeave?.()
    return true
  })

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    // Problems are saved work: closing the tab loses nothing.
    const blocker = guard.current()
    if (!blocker || blocker.kind === 'problems') return
    event.preventDefault()
    // Older engines still need returnValue set to show the native prompt.
    event.returnValue = ''
  }
  if (typeof window !== 'undefined') window.addEventListener('beforeunload', onBeforeUnload)

  return () => {
    removeHook()
    if (typeof window !== 'undefined') window.removeEventListener('beforeunload', onBeforeUnload)
  }
}
