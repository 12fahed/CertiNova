import type { Context } from 'hono'
import type { Bindings } from './bindings.ts'
import type { Deps } from './deps.ts'
import type { TeamCaller } from './services/context.ts'

export interface AppEnv {
  Bindings: Bindings
  Variables: {
    deps: Deps
    caller: TeamCaller
    ipHash: string
  }
}

export type AppContext = Context<AppEnv>

/** Runs work after the response, when the runtime allows it. */
export function defer(c: AppContext, task: Promise<unknown>): void {
  const safe = task.catch((error: unknown) => {
    c.get('deps').log.warn('deferred_failed', { name: (error as Error)?.name })
  })
  try {
    c.executionCtx.waitUntil(safe)
  } catch {
    // No execution context (plain app.request): the promise still runs.
  }
}
