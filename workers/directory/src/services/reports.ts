import { ErrorCode, ApiError, notFound } from '../errors.ts'
import { isHex, toHex } from '../encoding.ts'
import { LIMITS } from '../limits.ts'
import type { ReportReason } from '../stores/types.ts'
import { MS_PER_DAY } from '../time.ts'
import type { ServiceDeps } from './context.ts'

export type ReportTarget = { readonly keyId: string } | { readonly teamId: string }

export interface ReportInput {
  readonly target: ReportTarget
  readonly reason: ReportReason
  readonly message: string | null
}

export class ReportService {
  constructor(private readonly deps: ServiceDeps) {}

  /** Stores a report for later review. `reporterHash` is the day-salted IP hash. */
  async create(reporterHash: string, input: ReportInput): Promise<{ id: string }> {
    const now = this.deps.clock()
    const sent = await this.deps.stores.reports.countSince(reporterHash, now - MS_PER_DAY)
    if (sent >= LIMITS.reportsPerReporterPerDay) {
      throw new ApiError(429, ErrorCode.ReportLimit, 'too many reports today', {
        'retry-after': '3600',
      })
    }
    const keyId = 'keyId' in input.target ? input.target.keyId : null
    const teamId = 'teamId' in input.target ? input.target.teamId : null
    const exists =
      keyId !== null
        ? isHex(keyId, 8) && (await this.deps.stores.keys.get(keyId)) !== null
        : (await this.deps.stores.issuers.get(teamId!)) !== null
    if (!exists) throw notFound(ErrorCode.ReportTargetNotFound, 'nothing to report with that ID')

    const id = toHex(this.deps.random(16))
    await this.deps.stores.reports.insert({
      id,
      keyId,
      teamId,
      reason: input.reason,
      message: input.message,
      reporterHash,
      createdAt: now,
    })
    this.deps.log.info('report_received', { reason: input.reason })
    return { id }
  }
}
