import type { Bindings } from './bindings.ts'
import type { Deps } from './deps.ts'
import { MetricsService } from './services/metrics.ts'

/** The nightly cron: usage totals and raw-event retention. */
export async function runScheduled(deps: Pick<Deps, 'metrics' | 'clock' | 'log'>): Promise<void> {
  const run = await new MetricsService(deps.metrics, deps.clock).rollup()
  deps.log.info('usage_rollup', { fromDay: run.fromDay, toDay: run.toDay, deleted: run.deleted })
}

export function createScheduled(resolveDeps: (env: Bindings) => Deps) {
  return (_controller: ScheduledController, env: Bindings, ctx: ExecutionContext): void => {
    ctx.waitUntil(runScheduled(resolveDeps(env)))
  }
}
