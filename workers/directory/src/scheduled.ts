import type { Bindings } from './bindings.ts'
import type { Deps } from './deps.ts'
import { BackupService } from './services/backup.ts'
import { DomainRecheckService } from './services/domain-recheck.ts'
import { MetricsService } from './services/metrics.ts'
import { ReconcileService } from './services/reconcile.ts'

/** Cron expressions in wrangler.toml, one job each, so each gets its own time and limits. */
export const CRONS = {
  rollup: '17 3 * * *',
  domains: '27 3 * * *',
  reconcile: '37 3 * * *',
  backup: '47 3 * * *',
} as const

export type ScheduledJob = keyof typeof CRONS

type JobDeps = Pick<Deps, 'metrics' | 'stores' | 'dns' | 'backups' | 'reconcile' | 'clock' | 'log'>

const JOBS: Record<ScheduledJob, (deps: JobDeps) => Promise<void>> = {
  async rollup(deps) {
    const run = await new MetricsService(deps.metrics, deps.clock).rollup()
    deps.log.info('usage_rollup', { fromDay: run.fromDay, toDay: run.toDay, deleted: run.deleted })
  },
  async domains(deps) {
    const run = await new DomainRecheckService({
      domains: deps.stores.domains,
      dns: deps.dns,
      clock: deps.clock,
      log: deps.log,
    }).run()
    deps.log.info('domain_recheck', { ...run })
  },
  async reconcile(deps) {
    const setup = deps.reconcile
    if (!setup.ok) {
      deps.log.warn('reconcile_skipped', { reason: setup.reason })
      return
    }
    const run = await new ReconcileService({
      issuers: deps.stores.issuers,
      keys: deps.stores.keys,
      source: setup.source,
      clock: deps.clock,
      log: deps.log,
    }).run()
    if (run.stopped) deps.log.warn('reconcile_stopped', { reason: run.stopped })
    deps.log.info('reconcile', { ...run })
  },
  async backup(deps) {
    const setup = deps.backups
    if (!setup.ok) {
      deps.log.warn('backup_skipped', { reason: setup.reason })
      return
    }
    await new BackupService({ ...setup, clock: deps.clock, log: deps.log }).run()
  },
}

/** The jobs for a cron expression. An unknown one (a manual `/__scheduled` call) runs all. */
export function jobsFor(cron: string): ScheduledJob[] {
  const all = Object.keys(CRONS) as ScheduledJob[]
  const matching = all.filter((job) => CRONS[job] === cron)
  return matching.length > 0 ? matching : all
}

/** Runs the cron's jobs. One failing job is logged and never stops the others. */
export async function runScheduled(cron: string, deps: JobDeps): Promise<void> {
  for (const job of jobsFor(cron)) {
    try {
      await JOBS[job](deps)
    } catch (error) {
      deps.log.error('scheduled_job_failed', { job, name: (error as Error)?.name })
    }
  }
}

export function createScheduled(resolveDeps: (env: Bindings) => Deps) {
  return (controller: ScheduledController, env: Bindings, ctx: ExecutionContext): void => {
    ctx.waitUntil(runScheduled(controller.cron, resolveDeps(env)))
  }
}
