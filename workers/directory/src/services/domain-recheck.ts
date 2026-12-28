import type { DnsResolver } from '../dns/resolver.ts'
import { DnsError } from '../dns/resolver.ts'
import type { Logger } from '../log.ts'
import type { DomainRecheck, DomainRow, DomainStore } from '../stores/types.ts'
import { MS_PER_DAY, toDay, type Clock } from '../time.ts'
import { TXT_PREFIX, TXT_VALUE_PREFIX } from './domains.ts'

export const RECHECK = {
  /** Domains per run. Each costs one DNS lookup and one D1 write. */
  batch: 25,
  /** A domain is re-checked at most once in this time. */
  intervalMs: 20 * 3_600_000,
  /** Failed checks, on different UTC days in a row, before a domain loses its verified status. */
  failuresToUnverify: 3,
  /** Days a domain the re-check un-verified keeps being checked, so it can come back. */
  comebackDays: 30,
  /** Resolver outages in a row that end the run early. */
  maxOutages: 3,
} as const

export interface RecheckRun {
  readonly checked: number
  readonly passed: number
  readonly failed: number
  readonly unverified: number
  readonly reverified: number
  readonly outages: number
  readonly skipped: number
}

type Outcome = 'passed' | 'failed' | 'unverified' | 'reverified' | 'outage' | 'skipped'

/** What a found or missing TXT record does to a domain. Pure, so the rules are easy to test. */
export function recheckResult(row: DomainRow, found: boolean, now: number): DomainRecheck {
  const base = {
    status: row.status,
    verifiedAt: row.verifiedAt,
    lastCheckedAt: now,
    failedChecks: row.failedChecks,
    lastFailedDay: row.lastFailedDay,
    recheckedAt: now,
  }
  if (found) {
    return {
      ...base,
      status: 'verified',
      verifiedAt: row.status === 'verified' ? row.verifiedAt : now,
      failedChecks: 0,
      lastFailedDay: null,
    }
  }
  // Already un-verified: keep the streak, so the comeback window runs from the un-verify day.
  if (row.status !== 'verified') return base
  const day = toDay(now)
  if (row.lastFailedDay === day) return base
  const failedChecks = row.failedChecks + 1
  if (failedChecks < RECHECK.failuresToUnverify) {
    return { ...base, failedChecks, lastFailedDay: day }
  }
  return { ...base, status: 'failed', verifiedAt: null, failedChecks, lastFailedDay: day }
}

export interface DomainRecheckDeps {
  readonly domains: DomainStore
  readonly dns: DnsResolver
  readonly clock: Clock
  readonly log: Logger
}

/** The nightly re-check of verified domains (P12.19). */
export class DomainRecheckService {
  constructor(private readonly deps: DomainRecheckDeps) {}

  async run(): Promise<RecheckRun> {
    const now = this.deps.clock()
    const due = await this.deps.domains.dueForRecheck(
      now - RECHECK.intervalMs,
      toDay(now - RECHECK.comebackDays * MS_PER_DAY),
      RECHECK.failuresToUnverify,
      RECHECK.batch,
    )
    const counts: Record<Outcome, number> = {
      passed: 0,
      failed: 0,
      unverified: 0,
      reverified: 0,
      outage: 0,
      skipped: 0,
    }
    let outagesInARow = 0
    for (const row of due) {
      const outcome = await this.recheck(row, now)
      counts[outcome]++
      outagesInARow = outcome === 'outage' ? outagesInARow + 1 : 0
      if (outagesInARow >= RECHECK.maxOutages) {
        this.deps.log.warn('domain_recheck_stopped', { reason: 'dns_outage' })
        break
      }
    }
    return {
      checked: counts.passed + counts.failed + counts.unverified + counts.reverified,
      passed: counts.passed,
      failed: counts.failed,
      unverified: counts.unverified,
      reverified: counts.reverified,
      outages: counts.outage,
      skipped: counts.skipped,
    }
  }

  private async recheck(row: DomainRow, now: number): Promise<Outcome> {
    const { domains } = this.deps
    let values: string[]
    try {
      values = await this.deps.dns.txt(`${TXT_PREFIX}${row.domain}`)
    } catch (error) {
      if (!(error instanceof DnsError)) throw error
      if (error.outage) {
        // Not a failure. Moves the domain to the back of the queue; tomorrow tries again.
        await domains.saveRecheck(row, {
          status: row.status,
          verifiedAt: row.verifiedAt,
          lastCheckedAt: row.lastCheckedAt,
          failedChecks: row.failedChecks,
          lastFailedDay: row.lastFailedDay,
          recheckedAt: now,
        })
        return 'outage'
      }
      // The resolver answered for this name (SERVFAIL, REFUSED): the domain's DNS is broken.
      values = []
    }
    const found = values.includes(`${TXT_VALUE_PREFIX}${row.token}`)
    if (found && row.status !== 'verified') {
      const holder = await domains.verifiedHolder(row.domain)
      if (holder && holder.teamId !== row.teamId) {
        await domains.saveRecheck(row, recheckResult(row, false, now))
        return 'skipped'
      }
    }
    const result = recheckResult(row, found, now)
    if (!(await domains.saveRecheck(row, result))) return 'skipped'
    if (found) return row.status === 'verified' ? 'passed' : 'reverified'
    return result.status === 'verified' || row.status !== 'verified' ? 'failed' : 'unverified'
  }
}
